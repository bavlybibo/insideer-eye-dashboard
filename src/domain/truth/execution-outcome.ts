export type EndpointExecutionReportState =
  | "verified"
  | "completed"
  | "provider_required"
  | "suppressed"
  | "escalated"
  | "failed";

export function endpointExecutionTruth(reportedState: EndpointExecutionReportState) {
  const reportedTerminal = reportedState === "verified" || reportedState === "completed";
  return {
    reportedTerminal,
    persistedState: reportedTerminal ? "verification_pending" as const : reportedState,
    executionTruth: reportedTerminal ? "agent_reported" as const : undefined,
    verificationState: reportedTerminal ? "pending" as const : undefined,
    auditOutcome: reportedState === "failed" ? "failure" as const : "pending" as const,
  };
}

export type PatchProviderReportState = "installed" | "reboot_pending" | "verified" | "failed" | "rolled_back";

export function patchProviderReceiptTruth(reportedState: PatchProviderReportState) {
  const reportedTerminal = reportedState === "verified";
  const targetState = reportedState === "failed" ? "failed" as const
    : reportedState === "rolled_back" ? "rolled_back" as const
    : reportedState === "reboot_pending" ? "reboot_pending" as const
    : "verifying" as const;
  const attemptState = reportedState === "installed" || reportedTerminal
    ? "verifying" as const
    : reportedState;
  return {
    reportedTerminal,
    targetState,
    attemptState,
    finished: true,
    verificationState: reportedTerminal ? "pending" as const : undefined,
  };
}

export function remediationInventoryVerificationTruth(input: {
  verificationBoundary?: string;
  observedAt?: string;
  observedVersion?: string;
  targetVersion: string;
  rebootRequired: boolean;
}) {
  const boundaryMs = input.verificationBoundary ? new Date(input.verificationBoundary).getTime() : Number.NaN;
  const hasExecutionEvidence = Number.isFinite(boundaryMs);
  const observedMs = input.observedAt ? new Date(input.observedAt).getTime() : Number.NaN;
  const fresh = hasExecutionEvidence && Number.isFinite(observedMs) && observedMs > boundaryMs;
  const targetMatched = input.observedVersion === input.targetVersion;
  const verified = hasExecutionEvidence && fresh && targetMatched && !input.rebootRequired;
  return {
    hasExecutionEvidence,
    fresh,
    targetMatched,
    verified,
    reason: !hasExecutionEvidence ? "execution_evidence_required" as const
      : input.rebootRequired ? "reboot_pending" as const
      : !fresh ? "fresh_observation_required" as const
      : !targetMatched ? "target_state_not_observed" as const
      : "verified" as const,
  };
}
