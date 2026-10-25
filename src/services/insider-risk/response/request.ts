import { RepositoryError } from "@/repositories/repository-error";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { highImpactActions, stableResponseId } from "@/services/insider-risk/response/shared";
import type { EntityScope } from "@/types/tenancy";
import type { ResponseAction, ResponseActionState, ResponseActionType } from "@/types/insider-risk";
import type { SessionUser } from "@/types/user";

export async function requestResponseAction(input: {
  scope: EntityScope;
  incidentId: string;
  type: ResponseActionType;
  reason: string;
  target: ResponseAction["target"];
  provider: string;
  actor: SessionUser;
  correlationId: string;
}) {
  if (input.type === "terminate_process") {
    throw new RepositoryError(
      "VALIDATION_ERROR",
      "Terminate Process requires the governed endpoint exact-instance response workflow.",
    );
  }
  const repository = getInsiderRiskRepository();
  const incident = await repository.getIncident(input.scope, input.incidentId);
  if (!incident) {
    throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Incident not found.");
  }

  const now = new Date().toISOString();
  const state: ResponseActionState = highImpactActions.has(input.type)
    ? "pending_approval"
    : "approved";
  const action: ResponseAction = {
    ...input.scope,
    id: stableResponseId(
      "act",
      input.scope.tenantId,
      input.incidentId,
      input.type,
      input.correlationId,
    ),
    incidentId: input.incidentId,
    type: input.type,
    state,
    requestedBy: {
      id: input.actor.id,
      name: input.actor.name,
      email: input.actor.email,
      role: input.actor.role,
    },
    reason: input.reason,
    target: input.target,
    provider: input.provider,
    requestedAt: now,
    updatedAt: now,
    verificationEvidenceIds: [],
    stateHistory: [
      {
        state: "requested",
        occurredAt: now,
        actor: input.actor.name,
        source: "user",
        detail: input.reason,
      },
      {
        state,
        occurredAt: now,
        actor: state === "pending_approval" ? "Approval policy" : "Policy-authorized workflow",
        source: "system",
        detail: state === "pending_approval" ? "High-impact action requires approval." : "Low-impact action is approved by policy.",
      },
    ],
    version: 1,
  };
  await repository.createResponseAction(action);
  await recordSecurityAuditEvent({
    ...input.scope,
    type: "response.requested",
    actorId: input.actor.id,
    actorType: "user",
    targetId: action.id,
    correlationId: input.correlationId,
    outcome: "pending",
    details: {
      actionType: action.type,
      state: action.state,
      incidentId: input.incidentId,
    },
  });
  return action;
}
