import "server-only";

import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import type { DetectionEvidenceRecord } from "@/types/detection-evidence";
import type { DetectionEvidenceReadModel } from "@/types/detection-evidence-integration";
import type { EntityScope } from "@/types/tenancy";

async function buildReadModel(
  scope: EntityScope,
  evidence: DetectionEvidenceRecord | null,
): Promise<DetectionEvidenceReadModel | null> {
  if (!evidence) return null;
  const repository = getInsiderRiskRepository();
  const [sourceEvent, alert] = await Promise.all([
    repository.getTelemetryEvent(scope, evidence.sourceEventId),
    repository.getTelemetryEvent(scope, evidence.alertEventId),
  ]);
  if (!sourceEvent || !alert) {
    throw new Error(`Verified detection evidence ${evidence.evidenceId} has an incomplete retained event binding.`);
  }
  return {
    alert,
    evidence,
    sourceEvent,
    governedArtifactIds: [...evidence.screenshotEvidenceIds],
  };
}

export async function getDetectionEvidenceReadModel(scope: EntityScope, evidenceId: string) {
  const repository = getInsiderRiskRepository();
  return buildReadModel(scope, await repository.getDetectionEvidence(scope, evidenceId));
}

export async function getAlertDetectionEvidenceReadModel(scope: EntityScope, alertEventId: string) {
  const repository = getInsiderRiskRepository();
  return buildReadModel(scope, await repository.getDetectionEvidenceForAlert(scope, alertEventId));
}

export async function listAlertDetectionEvidenceReadModels(
  scope: EntityScope,
  alertEventIds: string[],
  retainedEvents: readonly import("@/types/insider-risk").NormalizedTelemetryEvent[] = [],
) {
  const repository = getInsiderRiskRepository();
  const records = await repository.listDetectionEvidenceForAlerts(scope, alertEventIds);
  const retained = new Map(retainedEvents.map((event) => [event.eventId, event]));
  return Promise.all(
    records.map(async (evidence) => {
      const sourceEvent =
        retained.get(evidence.sourceEventId) ?? (await repository.getTelemetryEvent(scope, evidence.sourceEventId));
      const alert =
        retained.get(evidence.alertEventId) ?? (await repository.getTelemetryEvent(scope, evidence.alertEventId));
      if (!sourceEvent || !alert) {
        throw new Error(`Verified detection evidence ${evidence.evidenceId} has an incomplete retained event binding.`);
      }
      return {
        alert,
        evidence,
        sourceEvent,
        governedArtifactIds: [...evidence.screenshotEvidenceIds],
      } satisfies DetectionEvidenceReadModel;
    }),
  );
}
