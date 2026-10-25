import { RepositoryError } from "@/repositories/repository-error";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { assertResponseTransition } from "@/services/insider-risk/response/shared";
import type { EntityScope } from "@/types/tenancy";
import type { ResponseActionState } from "@/types/insider-risk";
import type { SessionUser } from "@/types/user";

export async function verifyResponseAction(input: {
  scope: EntityScope;
  actionId: string;
  verified: boolean;
  summary: string;
  evidenceIds: string[];
  expectedVersion: number;
  actor: SessionUser;
  correlationId: string;
}) {
  const repository = getInsiderRiskRepository();
  const existingAction = await repository.getResponseAction(input.scope, input.actionId);
  if (!existingAction) {
    throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Response action not found.");
  }
  if (input.verified) {
    if (input.evidenceIds.length === 0) {
      throw new RepositoryError(
        "VALIDATION_ERROR",
        "Verification requires at least one stored evidence record.",
      );
    }
    const incidentEvidence = await repository.listEvidence(input.scope, existingAction.incidentId);
    const storedEvidenceIds = new Set(incidentEvidence.map((item) => item.id));
    const missingEvidenceIds = input.evidenceIds.filter((id) => !storedEvidenceIds.has(id));
    if (missingEvidenceIds.length) {
      throw new RepositoryError(
        "VALIDATION_ERROR",
        "Verification evidence must belong to the same tenant-scoped incident.",
        { missingEvidenceIds },
      );
    }
  }
  const updated = await repository.updateResponseAction(
    input.scope,
    input.actionId,
    input.expectedVersion,
    (current) => {
      const next: ResponseActionState = input.verified ? "verified" : "failed";
      assertResponseTransition(current.state, next);
      const occurredAt = new Date().toISOString();
      return {
        ...current,
        state: next,
        verificationEvidenceIds: input.evidenceIds,
        failureReason: input.verified ? current.failureReason : input.summary,
        updatedAt: occurredAt,
        stateHistory: [
          ...(current.stateHistory ?? []),
          {
            state: next,
            occurredAt,
            actor: input.actor.name,
            source: "user",
            detail: input.summary,
          },
        ],
        version: current.version + 1,
      };
    },
  );

  await recordSecurityAuditEvent({
    ...input.scope,
    type: input.verified ? "response.verified" : "response.verification_failed",
    actorId: input.actor.id,
    actorType: "user",
    targetId: input.actionId,
    correlationId: input.correlationId,
    outcome: input.verified ? "success" : "failure",
    details: {
      summary: input.summary,
      evidenceCount: input.evidenceIds.length,
      version: updated.version,
    },
  });
  return updated;
}
