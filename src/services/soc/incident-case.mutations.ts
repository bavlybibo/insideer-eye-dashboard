import "server-only";

import type { Sql } from "postgres";

import {
  INCIDENT_CASE_MANUAL_TRANSITIONS,
  allowedClosureClassifications,
} from "@/config/incident-case-lifecycle";
import { RepositoryError } from "@/repositories/repository-error";
import {
  assertEvidenceBelongsToCaseTx,
  assertResponseActionsBelongToCaseTx,
  defaultSlaMinutes,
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

type ValidatedIdentity = { id: string; displayName: string };

export async function updateCaseTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "update-case" }>,
  actor: SessionUser,
  owner: ValidatedIdentity | null,
) {
  const evidenceIds = input.evidenceIds ?? [];
  if (evidenceIds.length) await assertEvidenceBelongsToCaseTx(sql, scope, current.id, evidenceIds);
  if (input.phase === "closure") {
    throw new RepositoryError("VALIDATION_ERROR", "Use the evidence-bound closure workflow to close a case.");
  }
  if (
    input.phase
    && input.phase !== current.phase
    && !INCIDENT_CASE_MANUAL_TRANSITIONS[current.phase].includes(input.phase)
  ) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      `Case phase cannot move from ${current.phase} to ${input.phase}.`,
    );
  }

  const now = new Date().toISOString();
  const severityChanged = Boolean(input.severity && input.severity !== current.severity);
  const target = severityChanged ? defaultSlaMinutes(input.severity!) : current.slaTargetMinutes;
  const nextOwnerId = input.ownerId === null ? undefined : owner?.id ?? current.ownerId;
  const next: IncidentCase = {
    ...current,
    ownerId: nextOwnerId,
    severity: input.severity ?? current.severity,
    phase: input.phase ?? current.phase,
    slaTargetMinutes: target,
    slaDueAt: severityChanged
      ? new Date(new Date(current.openedAt).getTime() + target * 60_000).toISOString()
      : current.slaDueAt,
    slaSource: severityChanged ? "product_default_rebased_from_opened_at" : current.slaSource,
    version: current.version + 1,
    updatedAt: now,
  };
  if (input.phase === "investigation" && !next.investigationStartedAt) next.investigationStartedAt = now;
  if (input.phase === "decision" && !next.decisionRecordedAt) next.decisionRecordedAt = now;
  if (input.phase === "response" && !next.responseStartedAt) next.responseStartedAt = now;
  if (input.phase === "recovery" && !next.recoveryStartedAt) next.recoveryStartedAt = now;

  await persistCaseTx(sql, next);
  if (owner) {
    await sql`
      update incident_case_collaborators
      set role='contributor'
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and case_id=${current.id}
        and role='lead'
        and user_id<>${owner.id}
    `;
    await sql`
      insert into incident_case_collaborators (
        tenant_id, organization_id, environment_id, case_id, user_id,
        role, added_by, added_at
      ) values (
        ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
        ${current.id}, ${owner.id}, 'lead', ${actor.id}, ${now}
      )
      on conflict (tenant_id, case_id, user_id)
      do update set role='lead', added_by=excluded.added_by, added_at=excluded.added_at
    `;
  }
  await syncIncidentMembersTx(sql, scope, next);

  if (severityChanged) {
    await decisionTx(sql, next, actor, {
      decisionType: "severity",
      what: `Severity changed from ${current.severity} to ${next.severity}.`,
      why: input.reason,
      evidenceIds,
    });
  }
  if (input.phase && input.phase !== current.phase) {
    await decisionTx(sql, next, actor, {
      decisionType: input.phase === "response" ? "escalation" : "scope",
      what: `Case phase changed from ${current.phase} to ${next.phase}.`,
      why: input.reason,
      evidenceIds,
    });
  }
  const ownerChanged = input.ownerId !== undefined && next.ownerId !== current.ownerId;
  const ownerLabel = input.ownerId === null
    ? " · owner unassigned"
    : owner
      ? ` · owner ${owner.displayName}`
      : "";
  await activityTx(
    sql,
    next,
    actor,
    "case.updated",
    `Case updated${input.phase && input.phase !== current.phase ? ` · phase ${current.phase} → ${next.phase}` : ""}${ownerChanged ? ownerLabel : ""}.`,
    input.reason,
    evidenceIds,
    { previousVersion: current.version, version: next.version },
  );
  return { case: next };
}

export async function collaboratorTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "add-collaborator" | "remove-collaborator" }>,
  actor: SessionUser,
  user: ValidatedIdentity | null,
) {
  if (input.action === "remove-collaborator" && current.ownerId === input.userId) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Reassign the case owner before removing that owner from collaborators.",
    );
  }
  if (input.action === "add-collaborator") {
    await sql`
      insert into incident_case_collaborators (
        tenant_id, organization_id, environment_id, case_id, user_id,
        role, added_by, added_at
      ) values (
        ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${current.id},
        ${input.userId}, ${input.role}, ${actor.id}, now()
      )
      on conflict (tenant_id, case_id, user_id)
      do update set role=excluded.role, added_by=excluded.added_by, added_at=excluded.added_at
    `;
  } else {
    await sql`
      delete from incident_case_collaborators
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and case_id=${current.id}
        and user_id=${input.userId}
    `;
  }
  const next = { ...current, version: current.version + 1, updatedAt: new Date().toISOString() };
  await persistCaseTx(sql, next);
  await activityTx(
    sql,
    next,
    actor,
    input.action === "add-collaborator" ? "case.collaborator.added" : "case.collaborator.removed",
    input.action === "add-collaborator"
      ? `${user?.displayName ?? input.userId} added as ${input.role}.`
      : `Collaborator ${input.userId} removed.`,
    input.reason,
  );
  return { case: next };
}

export async function recordDecisionTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "record-decision" }>,
  actor: SessionUser,
) {
  if (["detection", "incident"].includes(current.phase)) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Move the case into investigation before recording an accountable decision.",
    );
  }
  if (input.decisionType === "closure") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Use the evidence-bound closure workflow so classification and root cause are captured together.",
    );
  }
  if (input.decisionType === "recovery" && current.phase !== "response") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "A recovery decision is only valid while the case is in response.",
    );
  }
  await assertEvidenceBelongsToCaseTx(sql, scope, current.id, input.evidenceIds);
  await assertResponseActionsBelongToCaseTx(sql, scope, current.id, input.responseActionIds ?? []);
  const now = new Date().toISOString();
  const entersDecision = current.phase === "investigation";
  const entersRecovery = current.phase === "response" && input.decisionType === "recovery";
  const next: IncidentCase = {
    ...current,
    phase: entersRecovery ? "recovery" : entersDecision ? "decision" : current.phase,
    decisionRecordedAt: current.decisionRecordedAt ?? now,
    recoveryStartedAt: entersRecovery ? current.recoveryStartedAt ?? now : current.recoveryStartedAt,
    version: current.version + 1,
    updatedAt: now,
  };
  await persistCaseTx(sql, next);
  const decision = await decisionTx(sql, next, actor, input);
  await activityTx(
    sql,
    next,
    actor,
    "case.decision.recorded",
    input.what,
    input.why,
    input.evidenceIds,
    {
      decisionId: decision.id,
      decisionType: input.decisionType,
      responseActionIds: input.responseActionIds ?? [],
    },
  );
  await syncIncidentMembersTx(sql, scope, next);
  return { case: next, decision };
}

export async function containmentTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "set-containment" }>,
  actor: SessionUser,
) {
  if (input.containmentState !== "none" && !["decision", "response", "recovery"].includes(current.phase)) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Containment requires an evidence-bound decision before the case enters response.",
    );
  }
  await assertEvidenceBelongsToCaseTx(sql, scope, current.id, input.evidenceIds);
  await assertResponseActionsBelongToCaseTx(sql, scope, current.id, input.responseActionIds ?? []);
  const now = new Date().toISOString();
  const shouldEnterResponse = current.phase === "decision" && input.containmentState !== "none";
  const next: IncidentCase = {
    ...current,
    containmentState: input.containmentState,
    phase: shouldEnterResponse ? "response" : current.phase,
    responseStartedAt: shouldEnterResponse
      ? current.responseStartedAt ?? now
      : current.responseStartedAt,
    version: current.version + 1,
    updatedAt: now,
  };
  await persistCaseTx(sql, next);
  await syncIncidentMembersTx(sql, scope, next);
  const decision = await decisionTx(sql, next, actor, {
    decisionType: "containment",
    what: `Containment state ${current.containmentState} → ${next.containmentState}.`,
    why: input.why,
    evidenceIds: input.evidenceIds,
    responseActionIds: input.responseActionIds,
  });
  await activityTx(
    sql,
    next,
    actor,
    "case.containment.changed",
    decision.what,
    input.why,
    input.evidenceIds,
    { decisionId: decision.id, responseActionIds: input.responseActionIds ?? [] },
  );
  return { case: next, decision };
}

export async function closeCaseTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "close-case" }>,
  actor: SessionUser,
) {
  if (["detection", "incident"].includes(current.phase)) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "A case must enter investigation before it can be closed.",
    );
  }
  if (input.closureReason === "remediated" && current.phase !== "recovery") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Remediated closure requires the case to pass through recovery first.",
    );
  }
  if (current.phase === "response") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Move the case into recovery before closing an active response.",
    );
  }
  await assertEvidenceBelongsToCaseTx(sql, scope, current.id, input.evidenceIds);
  if (!allowedClosureClassifications(input.closureReason).includes(input.classification)) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      `Classification ${input.classification} is inconsistent with closure reason ${input.closureReason}.`,
    );
  }
  if (input.closureReason === "remediated" && !input.recoveryVerifiedAt) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Remediated closure requires recovery verification evidence and timestamp.",
    );
  }
  const now = new Date().toISOString();
  const next: IncidentCase = {
    ...current,
    phase: "closure",
    state: "closed",
    closureReason: input.closureReason,
    classification: input.classification,
    rootCauseCategory: input.rootCauseCategory,
    rootCauseSummary: input.rootCauseSummary,
    recoveryStartedAt: current.recoveryStartedAt ?? input.recoveryVerifiedAt,
    closedAt: now,
    version: current.version + 1,
    updatedAt: now,
  };
  await persistCaseTx(sql, next);
  await syncIncidentMembersTx(sql, scope, next);
  const decision = await decisionTx(sql, next, actor, {
    decisionType: "closure",
    what: `Case closed · ${input.closureReason} · ${input.classification}.`,
    why: input.why,
    evidenceIds: input.evidenceIds,
  });
  await activityTx(
    sql,
    next,
    actor,
    "case.closed",
    decision.what,
    input.why,
    input.evidenceIds,
    {
      decisionId: decision.id,
      rootCauseCategory: input.rootCauseCategory,
      rootCauseSummary: input.rootCauseSummary,
      recoveryVerifiedAt: input.recoveryVerifiedAt ?? null,
    },
  );
  return { case: next, decision };
}
