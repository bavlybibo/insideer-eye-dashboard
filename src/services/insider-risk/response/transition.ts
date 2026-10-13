import { RepositoryError } from "@/repositories/repository-error";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { assertResponseTransition } from "@/services/insider-risk/response/shared";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export async function transitionResponseAction(input: {
  scope: EntityScope;
  actionId: string;
  state: "approved" | "rejected" | "sent" | "rolled_back";
  reason: string;
  expectedVersion: number;
  actor: SessionUser;
  correlationId: string;
}) {
  const repository = getInsiderRiskRepository();
  const updated = await repository.updateResponseAction(
    input.scope,
    input.actionId,
    input.expectedVersion,
    (current) => {
      assertResponseTransition(current.state, input.state);
      if (input.state === "sent" && current.state !== "approved") {
        throw new RepositoryError(
          "VALIDATION_ERROR",
          "Only approved actions can be sent to a provider.",
        );
      }
      const occurredAt = new Date().toISOString();
      return {
        ...current,
        state: input.state,
        approvedBy:
          input.state === "approved"
            ? {
                id: input.actor.id,
                name: input.actor.name,
                email: input.actor.email,
                role: input.actor.role,
              }
            : current.approvedBy,
        updatedAt: occurredAt,
        stateHistory: [
          ...(current.stateHistory ?? []),
          {
            state: input.state,
            occurredAt,
            actor: input.actor.name,
            source: "user",
            detail: input.reason,
          },
        ],
        rollbackInformation:
          input.state === "rolled_back" ? input.reason : current.rollbackInformation,
        failureReason:
          input.state === "rejected" ? input.reason : current.failureReason,
        version: current.version + 1,
      };
    },
  );

  await recordSecurityAuditEvent({
    ...input.scope,
    type: `response.${input.state}`,
    actorId: input.actor.id,
    actorType: "user",
    targetId: input.actionId,
    correlationId: input.correlationId,
    outcome: input.state === "rejected" ? "failure" : "success",
    details: { reason: input.reason, version: updated.version },
  });
  return updated;
}
