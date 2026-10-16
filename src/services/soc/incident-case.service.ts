import "server-only";

import { hasPermission } from "@/config/rbac";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { RepositoryError } from "@/repositories/repository-error";
import { findIamUserById, listIamUsers } from "@/services/iam/directory.service";
import { mergeCaseTx, splitCaseTx } from "@/services/soc/incident-case.lineage";
import { relateCaseTx } from "@/services/soc/incident-case.relations";
import {
  closeCaseTx,
  collaboratorTx,
  containmentTx,
  recordDecisionTx,
  updateCaseTx,
} from "@/services/soc/incident-case.mutations";
import { activityTx, calculateCaseSla } from "@/services/soc/incident-case.persistence";
import { loadCaseCollectionsTx, loadMembersTx } from "@/services/soc/incident-case.read-store";
import {
  acquireCasePairLockTx,
  assertEvidenceBelongsToCaseTx,
  createCaseForIncidentTx,
  loadCaseByIncidentTx,
  nextId,
} from "@/services/soc/incident-case.store";
import type { IncidentCase, IncidentCaseActionRequest, IncidentCaseWorkspace } from "@/types/incident-case";
import type { InsiderIncident } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function assertVersion(record: IncidentCase, expected: number) {
  if (record.version !== expected) {
    throw new RepositoryError(
      "VERSION_CONFLICT",
      `Case changed from v${expected} to v${record.version}. Refresh before saving.`,
      { currentVersion: record.version },
    );
  }
}

function assertOpen(record: IncidentCase) {
  if (record.state !== "open") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      `Case is ${record.state} and cannot accept this operation.`,
    );
  }
}

async function validateIncidentIdentity(scope: EntityScope, userId: string) {
  const user = await findIamUserById(scope, userId);
  if (!user || !user.active || !hasPermission(user.role, "incidents.view")) {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Case owner/collaborator must be an active identity with incident visibility.",
    );
  }
  return user;
}

export async function ensureIncidentCaseForIncident(incident: InsiderIncident) {
  const sql = getPostgresClient();
  return withRlsScope(sql, incident, (tx) => createCaseForIncidentTx(tx, {
    id: incident.id,
    tenantId: incident.tenantId,
    organizationId: incident.organizationId,
    environmentId: incident.environmentId,
    title: incident.title,
    severity: incident.severity,
    ownerId: incident.ownerId,
    createdAt: incident.createdAt,
    updatedAt: incident.updatedAt,
    status: incident.status,
    evidenceIds: incident.evidenceIds,
  }));
}

export async function getIncidentCaseWorkspace(
  scope: EntityScope,
  incidentId: string,
): Promise<IncidentCaseWorkspace | null> {
  const sql = getPostgresClient();
  const recordData = await withRlsScope(sql, scope, async (tx) => {
    const record = await loadCaseByIncidentTx(tx, scope, incidentId);
    if (!record) return null;
    const [members, collections] = await Promise.all([
      loadMembersTx(tx, scope, record.id),
      loadCaseCollectionsTx(tx, scope, record.id),
    ]);
    return { record, members, collections };
  });
  if (!recordData) return null;

  const directory = await listIamUsers(scope, undefined, 1, 250);
  return {
    case: recordData.record,
    members: recordData.members,
    ...recordData.collections,
    sla: calculateCaseSla(recordData.record),
    availableCollaborators: directory.users
      .filter((user) => user.active && hasPermission(user.role, "incidents.view"))
      .map((user) => ({ id: user.id, name: user.displayName, email: user.email })),
  };
}

async function appendCaseEntry(
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "add-entry" }>,
  actor: SessionUser,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const now = new Date().toISOString();
    const id = nextId(input.kind === "comment" ? "cmt" : "note");
    const record = {
      id,
      kind: input.kind,
      body: input.body,
      authorId: actor.id,
      authorLabel: actor.name,
      createdAt: now,
      updatedAt: now,
    };
    await tx`
      insert into incident_case_entries (
        id, tenant_id, organization_id, environment_id, case_id, kind,
        body, author_id, author_label, created_at, updated_at, record
      ) values (
        ${id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
        ${current.id}, ${input.kind}, ${input.body}, ${actor.id}, ${actor.name},
        ${now}, ${now}, ${tx.json(record)}
      )
    `;
    await activityTx(
      tx,
      current,
      actor,
      `case.${input.kind}.added`,
      input.kind === "comment" ? "Investigation comment added." : "Analyst note added.",
      "Human-authored case context; this is not source evidence.",
    );
    return { case: current, createdId: id };
  });
}

async function changeEvidenceBookmark(
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "bookmark-evidence" | "remove-bookmark" }>,
  actor: SessionUser,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    await assertEvidenceBelongsToCaseTx(tx, scope, current.id, [input.evidenceId]);
    if (input.action === "bookmark-evidence") {
      await tx`
        insert into incident_case_evidence_bookmarks (
          tenant_id, organization_id, environment_id, case_id,
          evidence_id, note, bookmarked_by, bookmarked_at
        ) values (
          ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${current.id},
          ${input.evidenceId}, ${input.note ?? null}, ${actor.id}, now()
        )
        on conflict (tenant_id, case_id, evidence_id)
        do update set
          note=excluded.note,
          bookmarked_by=excluded.bookmarked_by,
          bookmarked_at=excluded.bookmarked_at
      `;
    } else {
      await tx`
        delete from incident_case_evidence_bookmarks
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and case_id=${current.id}
          and evidence_id=${input.evidenceId}
      `;
    }
    const verb = input.action === "bookmark-evidence" ? "Bookmarked" : "Removed bookmark for";
    await activityTx(
      tx,
      current,
      actor,
      input.action === "bookmark-evidence"
        ? "case.evidence.bookmarked"
        : "case.evidence.unbookmarked",
      `${verb} evidence ${input.evidenceId}.`,
      "Evidence curation changed; the source evidence record itself was not modified.",
      [input.evidenceId],
    );
    return { case: current };
  });
}

export async function executeIncidentCaseAction(
  scope: EntityScope,
  incidentId: string,
  input: IncidentCaseActionRequest,
  actor: SessionUser,
) {
  const ownerCandidate = input.action === "update-case" && input.ownerId
    ? await validateIncidentIdentity(scope, input.ownerId)
    : input.action === "add-collaborator"
      ? await validateIncidentIdentity(scope, input.userId)
      : null;
  const sql = getPostgresClient();
  const current = await withRlsScope(sql, scope, (tx) => loadCaseByIncidentTx(
    tx,
    scope,
    incidentId,
    false,
  ));
  if (!current) {
    throw new RepositoryError(
      "RESOURCE_NOT_FOUND",
      "Incident case not found. Run migration 016 and retry.",
    );
  }

  if (input.action === "add-entry") return appendCaseEntry(scope, current, input, actor);
  if (input.action === "bookmark-evidence" || input.action === "remove-bookmark") {
    return changeEvidenceBookmark(scope, current, input, actor);
  }

  return withRlsScope(sql, scope, async (tx) => {
    if (input.action === "link-related-case" || input.action === "merge-case") {
      await acquireCasePairLockTx(tx, scope, [incidentId, input.targetIncidentId]);
    }
    const locked = await loadCaseByIncidentTx(tx, scope, incidentId, true);
    if (!locked) throw new RepositoryError("RESOURCE_NOT_FOUND", "Incident case not found.");
    assertVersion(locked, input.expectedVersion);
    assertOpen(locked);

    if (input.action === "update-case") {
      return updateCaseTx(tx, scope, locked, input, actor, ownerCandidate);
    }
    if (input.action === "add-collaborator" || input.action === "remove-collaborator") {
      return collaboratorTx(tx, scope, locked, input, actor, ownerCandidate);
    }
    if (input.action === "record-decision") {
      return recordDecisionTx(tx, scope, locked, input, actor);
    }
    if (input.action === "set-containment") return containmentTx(tx, scope, locked, input, actor);
    if (input.action === "close-case") return closeCaseTx(tx, scope, locked, input, actor);
    if (input.action === "link-related-case") return relateCaseTx(tx, scope, locked, input, actor);
    if (input.action === "merge-case") return mergeCaseTx(tx, scope, locked, input, actor);
    return splitCaseTx(tx, scope, locked, input, actor);
  });
}
