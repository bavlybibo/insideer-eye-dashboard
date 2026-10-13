import type { AgentCommand, AgentJsonObject } from "@/types/agent-control-plane";
import type {
  DetectionEvidenceCompleteness,
  DetectionEvidenceIntegrityState,
  DetectionEvidenceRecord,
  DetectionProviderQualityV1,
} from "@/types/detection-evidence";
import type { DetectionEvidenceReadModel } from "@/types/detection-evidence-integration";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { OperationalAlertEvidenceSummary } from "@/types/operational-alert";

export type TruthTone = "success" | "info" | "warning" | "danger" | "neutral";
export type EvidenceAvailability =
  | "structured"
  | "legacy"
  | "expected_unavailable"
  | "ingestion_failed"
  | "mismatch"
  | "unsupported";

const integrityLabels: Record<DetectionEvidenceIntegrityState, string> = {
  verified: "Verified",
  unverified: "Unverified",
  mismatch: "Integrity mismatch",
  unsupported: "Unsupported schema",
};

const completenessLabels: Record<DetectionEvidenceCompleteness, string> = {
  complete: "Complete",
  partial: "Partial",
  provider_limited: "Provider limited",
  simulated: "Simulated",
};

export function integrityPresentation(state: DetectionEvidenceIntegrityState) {
  return {
    label: integrityLabels[state],
    tone:
      state === "verified" ? ("success" as const) : state === "mismatch" ? ("danger" as const) : ("warning" as const),
  };
}

export function completenessPresentation(state: DetectionEvidenceCompleteness) {
  return {
    label: completenessLabels[state],
    tone:
      state === "complete" ? ("success" as const) : state === "simulated" ? ("info" as const) : ("warning" as const),
  };
}

export function providerTruthPresentation(
  truthState: DetectionEvidenceRecord["truthState"],
  providerState: DetectionProviderQualityV1["providerState"],
) {
  const simulated = truthState === "simulated";
  const degraded = providerState !== "active" || truthState === "delayed" || truthState === "partial";
  return {
    label: simulated
      ? "Simulated / demo"
      : degraded
        ? `${providerState.replaceAll("_", " ")} / ${truthState.replaceAll("_", " ")}`
        : "Provider observed",
    tone: simulated ? ("info" as const) : degraded ? ("warning" as const) : ("success" as const),
  };
}

export function evidenceAvailabilityForAlert(
  alertEvent: Pick<NormalizedTelemetryEvent, "eventType" | "metadata">,
  model?: DetectionEvidenceReadModel,
): "structured" | "legacy" | "expected_unavailable" {
  if (model) return "structured";
  const expectedId = alertEvent.eventType === "alert_raised" ? alertEvent.metadata.detectionEvidenceId : undefined;
  return typeof expectedId === "string" && expectedId.trim() ? "expected_unavailable" : "legacy";
}

export function buildOperationalAlertEvidenceSummary(
  model: DetectionEvidenceReadModel,
): OperationalAlertEvidenceSummary {
  const { evidence, sourceEvent } = model;
  const pid = sourceEvent.process?.pid;
  const startedAtEpochSeconds = sourceEvent.process?.startedAtEpochSeconds;
  return {
    alertEventId: evidence.alertEventId,
    evidenceId: evidence.evidenceId,
    integrityState: evidence.integrityState,
    completeness: evidence.completeness,
    truthState: evidence.truthState,
    providerState: evidence.providerQuality.providerState,
    ruleId: evidence.ruleId,
    ruleVersion: evidence.ruleVersion,
    ruleMode: evidence.ruleMode,
    riskScore: evidence.riskScore,
    riskLevel: evidence.riskLevel,
    attackTechniqueIds: evidence.attackMappings.map((mapping) => mapping.techniqueId),
    exactProcessTarget:
      Number.isInteger(pid) &&
      Number(pid) > 4 &&
      Number.isInteger(startedAtEpochSeconds) &&
      Number(startedAtEpochSeconds) > 0
        ? { pid: Number(pid), startedAtEpochSeconds: Number(startedAtEpochSeconds) }
        : null,
  };
}

function objectValue(value: unknown): AgentJsonObject | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as AgentJsonObject) : undefined;
}

export function commandReceiptPresentation(command: AgentCommand) {
  const executionReceipt = objectValue(command.agentResult?.executionReceipt);
  const targetVerified = executionReceipt?.targetVerified === true;
  const verifiedSuccess = command.state === "completed" && targetVerified;
  const failed =
    ["failed", "rolled_back", "cancelled", "expired"].includes(command.state) ||
    (command.state === "completed" && !targetVerified);
  return {
    targetVerified,
    label: verifiedSuccess
      ? "Verified completed"
      : failed
        ? "Not verified / failed"
        : command.state.replaceAll("_", " "),
    tone: verifiedSuccess ? ("success" as const) : failed ? ("danger" as const) : ("info" as const),
    verificationState:
      typeof executionReceipt?.verificationState === "string" ? executionReceipt.verificationState : "Not reported",
  };
}

export function commandTargetsExactProcess(
  command: Pick<AgentCommand, "commandType" | "parameters">,
  target: { pid: number; startedAtEpochSeconds: number },
) {
  return (
    command.commandType === "terminate_process" &&
    command.parameters.pid === target.pid &&
    command.parameters.startedAtEpochSeconds === target.startedAtEpochSeconds
  );
}
