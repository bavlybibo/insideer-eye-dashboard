import "server-only";

import type { Sql } from "postgres";

import { RepositoryError } from "@/repositories/repository-error";
import { loadMembersTx } from "@/services/soc/incident-case.read-store";
import {
  assertEvidenceBelongsToCaseTx,
  defaultSlaMinutes,
  loadCaseByIncidentTx,
  nextId,
} from "@/services/soc/incident-case.store";
import {
  activityTx,
  decisionTx,
  persistCaseTx,
  syncIncidentMembersTx,
} from "@/services/soc/incident-case.persistence";
import type { IncidentCase, IncidentCaseActionRequest } from "@/types/incident-case";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function assertOpen(record: IncidentCase) {
  if (record.state !== "open") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      `Case is ${record.state} and cannot accept this operation.`,
    );
  }
}

function severityRank(value: IncidentCase["severity"]) {
  return { low: 1, medium: 2, high: 3, critical: 4 }[value];
}

async function copyCaseCurationTx(
  sql: Sql,
  scope: EntityScope,
  sourceCaseId: string,
  targetCaseId: string,
  actor: SessionUser,
  occurredAt: string,
) {
  await sql`
    insert into incident_case_collaborators (
      tenant_id, organization_id, environment_id, case_id, user_id,
      role, added_by, added_at
    )
    select
      tenant_id, organization_id, environment_id, ${targetCaseId}, user_id,
      role, ${actor.id}, ${occurredAt}
    from incident_case_collaborators
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and case_id=${sourceCaseId}
    on conflict (tenant_id, case_id, user_id) do nothing
  `;
  await sql`
    insert into incident_case_evidence_bookmarks (
      tenant_id, organization_id, environment_id, case_id, evidence_id,
      note, bookmarked_by, bookmarked_at
    )
    select
      tenant_id, organization_id, environment_id, ${targetCaseId}, evidence_id,
      note, bookmarked_by, bookmarked_at
    from incident_case_evidence_bookmarks
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and case_id=${sourceCaseId}
    on conflict (tenant_id, case_id, evidence_id) do nothing
  `;
}

export async function mergeCaseTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "merge-case" }>,
  actor: SessionUser,
) {
  await assertEvidenceBelongsToCaseTx(sql, scope, current.id, input.evidenceIds);
  const target = await loadCaseByIncidentTx(sql, scope, input.targetIncidentId, true);
  if (!target) throw new RepositoryError("RESOURCE_NOT_FOUND", "Target incident case was not found.");
  if (target.id === current.id) {
    throw new RepositoryError("VALIDATION_ERROR", "A case cannot be merged into itself.");
  }
  assertOpen(target);

  const now = new Date().toISOString();
  const severity = severityRank(current.severity) > severityRank(target.severity)
    ? current.severity
    : target.severity;
  const targetMinutes = Math.min(
    current.slaTargetMinutes,
    target.slaTargetMinutes,
    defaultSlaMinutes(severity),
  );
  const targetDue = new Date(Math.min(
    new Date(current.slaDueAt).getTime(),
    new Date(target.slaDueAt).getTime(),
  )).toISOString();

  const decision = await decisionTx(sql, current, actor, {
    decisionType: "scope",
    what: `Merged ${current.id} into ${target.id}.`,
    why: input.why,
    evidenceIds: input.evidenceIds,
  });
  await copyCaseCurationTx(sql, scope, current.id, target.id, actor, now);
  await sql`
    update incident_case_incidents
    set case_id=${target.id}, relation='merged', added_by=${actor.id}, added_at=${now}
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and case_id=${current.id}
  `;

  const nextTarget: IncidentCase = {
    ...target,
    severity,
    slaTargetMinutes: targetMinutes,
    slaDueAt: targetDue,
    slaSource: "merge_inherited_earliest",
    version: target.version + 1,
    updatedAt: now,
  };
  const merged: IncidentCase = {
    ...current,
    phase: "closure",
    state: "merged",
    closureReason: "duplicate",
    classification: "duplicate",
    mergedIntoCaseId: target.id,
    closedAt: now,
    version: current.version + 1,
    updatedAt: now,
  };
  await persistCaseTx(sql, nextTarget);
  await persistCaseTx(sql, merged);

  const relationId = nextId("rel");
  await sql`
    insert into incident_case_relations (
      id, tenant_id, organization_id, environment_id, source_case_id,
      target_case_id, relation, reason, created_by, created_at
    ) values (
      ${relationId}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
      ${current.id}, ${target.id}, 'merged_into', ${input.why}, ${actor.id}, ${now}
    )
  `;
  await activityTx(
    sql,
    merged,
    actor,
    "case.merged",
    decision.what,
    input.why,
    input.evidenceIds,
    { targetCaseId: target.id, decisionId: decision.id },
  );
  await activityTx(
    sql,
    nextTarget,
    actor,
    "case.merge.received",
    `Received incident members from ${current.id}.`,
    input.why,
    input.evidenceIds,
    { sourceCaseId: current.id, decisionId: decision.id },
  );
  await syncIncidentMembersTx(sql, scope, nextTarget);
  return { case: merged, targetCase: nextTarget, relationId, decision };
}

async function evidenceForSelectedMembersTx(
  sql: Sql,
  scope: EntityScope,
  incidentIds: string[],
  evidenceIds: string[],
) {
  if (!evidenceIds.length) return [];
  const rows = await sql<{ id: string }[]>`
    select id from incident_evidence
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and incident_id = any(${incidentIds}::text[])
      and id = any(${evidenceIds}::text[])
  `;
  return rows.map((row) => row.id);
}

export async function splitCaseTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "split-case" }>,
  actor: SessionUser,
) {
  await assertEvidenceBelongsToCaseTx(sql, scope, current.id, input.evidenceIds);
  const members = await loadMembersTx(sql, scope, current.id);
  const selected = [...new Set(input.incidentIds)];
  if (selected.length >= members.length) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Split must leave at least one incident member in the source case.",
    );
  }
  if (selected.some((id) => !members.some((member) => member.incidentId === id))) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Split incident members must belong to the current case.",
    );
  }

  const now = new Date().toISOString();
  const newId = nextId("case");
  const childEvidenceIds = await evidenceForSelectedMembersTx(
    sql,
    scope,
    selected,
    input.evidenceIds,
  );
  const decision = await decisionTx(sql, current, actor, {
    decisionType: "scope",
    what: `Split ${selected.length} incident member(s) into ${newId}.`,
    why: input.why,
    evidenceIds: input.evidenceIds,
  });
  const child: IncidentCase = {
    ...current,
    id: newId,
    title: input.title,
    state: "open",
    closureReason: undefined,
    classification: undefined,
    rootCauseCategory: undefined,
    rootCauseSummary: undefined,
    mergedIntoCaseId: undefined,
    version: 1,
    closedAt: undefined,
    updatedAt: now,
    slaSource: "split_inherited_original_clock",
  };
  await sql`
    insert into incident_cases (
      id, tenant_id, organization_id, environment_id, title, phase, state,
      severity, owner_id, containment_state, sla_target_minutes, sla_due_at,
      sla_source, version, opened_at, investigation_started_at, decision_recorded_at,
      response_started_at, recovery_started_at, updated_at, record
    ) values (
      ${child.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
      ${child.title}, ${child.phase}, ${child.state}, ${child.severity},
      ${child.ownerId ?? null}, ${child.containmentState}, ${child.slaTargetMinutes},
      ${child.slaDueAt}, ${child.slaSource}, 1, ${child.openedAt},
      ${child.investigationStartedAt ?? null}, ${child.decisionRecordedAt ?? null},
      ${child.responseStartedAt ?? null}, ${child.recoveryStartedAt ?? null},
      ${now}, ${sql.json(child)}
    )
  `;
  await sql`
    insert into incident_case_collaborators (
      tenant_id, organization_id, environment_id, case_id, user_id,
      role, added_by, added_at
    )
    select
      tenant_id, organization_id, environment_id, ${child.id}, user_id,
      role, ${actor.id}, ${now}
    from incident_case_collaborators
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and case_id=${current.id}
    on conflict (tenant_id, case_id, user_id) do nothing
  `;
  await sql`
    update incident_case_incidents
    set case_id=${child.id}, relation='split', added_by=${actor.id}, added_at=${now}
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and case_id=${current.id}
      and incident_id = any(${selected}::text[])
  `;
  await sql`
    update incident_case_evidence_bookmarks b
    set case_id=${child.id}
    where b.tenant_id=${scope.tenantId}
      and b.organization_id=${scope.organizationId}
      and b.environment_id=${scope.environmentId}
      and b.case_id=${current.id}
      and exists (
        select 1 from incident_evidence e
        where e.tenant_id=b.tenant_id
          and e.id=b.evidence_id
          and e.incident_id = any(${selected}::text[])
      )
  `;

  const sourceNext: IncidentCase = {
    ...current,
    version: current.version + 1,
    updatedAt: now,
  };
  await persistCaseTx(sql, sourceNext);
  const relA = nextId("rel");
  const relB = nextId("rel");
  await sql`
    insert into incident_case_relations (
      id, tenant_id, organization_id, environment_id, source_case_id,
      target_case_id, relation, reason, created_by, created_at
    ) values
      (
        ${relA}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
        ${current.id}, ${child.id}, 'split_to', ${input.why}, ${actor.id}, ${now}
      ),
      (
        ${relB}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
        ${child.id}, ${current.id}, 'split_from', ${input.why}, ${actor.id}, ${now}
      )
  `;
  await activityTx(
    sql,
    sourceNext,
    actor,
    "case.split",
    decision.what,
    input.why,
    input.evidenceIds,
    { childCaseId: child.id, incidentIds: selected, decisionId: decision.id },
  );
  await activityTx(
    sql,
    child,
    actor,
    "case.split.created",
    `Case created from ${current.id}.`,
    input.why,
    childEvidenceIds,
    { sourceCaseId: current.id, incidentIds: selected, sourceDecisionId: decision.id },
  );
  await syncIncidentMembersTx(sql, scope, sourceNext);
  await syncIncidentMembersTx(sql, scope, child);
  return { case: sourceNext, childCase: child, decision };
}
