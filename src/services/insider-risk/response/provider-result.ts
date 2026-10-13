import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { assertResponseTransition, stableResponseId } from "@/services/insider-risk/response/shared";
import type { EntityScope } from "@/types/tenancy";
import type { EvidenceRecord, ResponseActionState } from "@/types/insider-risk";

export async function recordProviderResult(input: {
  scope: EntityScope;
  actionId: string;
  state: "acknowledged" | "executed" | "failed";
  commandId: string;
  result: string;
  failureReason?: string;
  evidence?: {
    title: string;
    summary: string;
    integrityHash: string;
    observedAt: string;
  };
  expectedVersion: number;
  providerId: string;
  correlationId: string;
}) {
  const repository = getInsiderRiskRepository();
  const updated = await repository.updateResponseAction(
    input.scope,
    input.actionId,
    input.expectedVersion,
    (current) => {
      assertResponseTransition(current.state, input.state);
      const effectiveState: ResponseActionState =
        input.state === "executed" ? "verification_pending" : input.state;
      const occurredAt = new Date().toISOString();
      const providerHistory = [
        ...(current.stateHistory ?? []),
        {
          state: input.state,
          occurredAt,
          actor: input.providerId,
          source: "provider" as const,
          detail: input.failureReason ?? input.result,
        },
        ...(input.state === "executed"
          ? [{
              state: "verification_pending" as const,
              occurredAt,
              actor: "Verification policy",
              source: "system" as const,
              detail: "Execution was reported by the provider; independent verification is still required.",
            }]
          : []),
      ];
      return {
        ...current,
        state: effectiveState,
        commandId: input.commandId,
        acknowledgement:
          input.state === "acknowledged" ? input.result : current.acknowledgement,
        executionResult:
          input.state === "executed" ? input.result : current.executionResult,
        failureReason:
          input.state === "failed" ? input.failureReason ?? input.result : current.failureReason,
        updatedAt: occurredAt,
        stateHistory: providerHistory,
        version: current.version + 1,
      };
    },
  );

  if (input.evidence) {
    const evidence: EvidenceRecord = {
      ...input.scope,
      id: stableResponseId("evd", input.actionId, input.commandId, input.evidence.integrityHash),
      incidentId: updated.incidentId,
      eventId: input.commandId,
      type: "provider_result",
      title: input.evidence.title,
      summary: input.evidence.summary,
      source: input.providerId,
      observedAt: input.evidence.observedAt,
      collectedAt: new Date().toISOString(),
      integrityHash: input.evidence.integrityHash,
      confidence: 100,
      privacyClassification: "operational",
      truthState: "provider_observed",
    };
    await repository.createEvidence(evidence);
  }

  await recordSecurityAuditEvent({
    ...input.scope,
    type: `response.provider_${input.state}`,
    actorId: input.providerId,
    actorType: "provider",
    targetId: input.actionId,
    correlationId: input.correlationId,
    outcome: input.state === "failed" ? "failure" : "success",
    details: {
      commandId: input.commandId,
      resultingState: updated.state,
      version: updated.version,
    },
  });
  return updated;
}
