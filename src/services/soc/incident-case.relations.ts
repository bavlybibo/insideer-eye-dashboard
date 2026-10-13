import "server-only";

import type { Sql } from "postgres";

import { RepositoryError } from "@/repositories/repository-error";
import { activityTx, decisionTx, persistCaseTx } from "@/services/soc/incident-case.persistence";
import {
  assertEvidenceBelongsToCaseTx,
  loadCaseByIncidentTx,
  nextId,
} from "@/services/soc/incident-case.store";
import type { IncidentCase, IncidentCaseActionRequest } from "@/types/incident-case";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export async function relateCaseTx(
  sql: Sql,
  scope: EntityScope,
  current: IncidentCase,
  input: Extract<IncidentCaseActionRequest, { action: "link-related-case" }>,
  actor: SessionUser,
) {
  await assertEvidenceBelongsToCaseTx(sql, scope, current.id, input.evidenceIds);
  const target = await loadCaseByIncidentTx(sql, scope, input.targetIncidentId, true);
  if (!target) throw new RepositoryError("RESOURCE_NOT_FOUND", "Related incident case was not found.");
  if (target.id === current.id) {
    throw new RepositoryError("VALIDATION_ERROR", "A case cannot be related to itself.");
  }

  const [sourceCaseId, targetCaseId] = [current.id, target.id].sort();
  const duplicate = await sql<{ id: string }[]>`
    select id from incident_case_relations
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and source_case_id=${sourceCaseId}
      and target_case_id=${targetCaseId}
      and relation='related'
    limit 1
    for update
  `;
  if (duplicate.length) {
    throw new RepositoryError("VALIDATION_ERROR", "These cases are already related.");
  }

  const now = new Date().toISOString();
  const relationId = nextId("rel");
  const decision = await decisionTx(sql, current, actor, {
    decisionType: "scope",
    what: `Related ${current.id} to ${target.id}.`,
    why: input.why,
    evidenceIds: input.evidenceIds,
  });
  await sql`
    insert into incident_case_relations (
      id, tenant_id, organization_id, environment_id, source_case_id,
      target_case_id, relation, reason, created_by, created_at
    ) values (
      ${relationId}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
      ${sourceCaseId}, ${targetCaseId}, 'related', ${input.why}, ${actor.id}, ${now}
    )
  `;

  const next: IncidentCase = {
    ...current,
    version: current.version + 1,
    updatedAt: now,
  };
  await persistCaseTx(sql, next);
  await activityTx(
    sql,
    next,
    actor,
    "case.related",
    decision.what,
    input.why,
    input.evidenceIds,
    { peerCaseId: target.id, relationId, decisionId: decision.id },
  );
  await activityTx(
    sql,
    target,
    actor,
    "case.related.received",
    `Related to ${current.id}.`,
    input.why,
    [],
    { peerCaseId: current.id, relationId, sourceDecisionId: decision.id },
  );
  return { case: next, relatedCase: target, relationId, decision };
}
