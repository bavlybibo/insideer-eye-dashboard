import type { AgentCommandState } from "@/types/agent-control-plane";
import type {
  DetectionEvidenceCompleteness,
  DetectionEvidenceIntegrityState,
  DetectionProviderQualityV1,
} from "@/types/detection-evidence";
import type { DataTruthState, TelemetrySeverity } from "@/types/insider-risk";

export type OperationalAlertStatus = "new" | "acknowledged" | "investigating" | "resolved" | "suppressed";

export type OperationalAlertEvidenceSummary = {
  alertEventId: string;
  evidenceId: string;
  integrityState: DetectionEvidenceIntegrityState;
  completeness: DetectionEvidenceCompleteness;
  truthState: "provider_observed" | "simulated" | "delayed" | "partial";
  providerState: DetectionProviderQualityV1["providerState"];
  ruleId: string;
  ruleVersion: string;
  ruleMode: "disabled" | "audit" | "warn" | "block";
  riskScore: number;
  riskLevel: "normal" | "guarded" | "elevated" | "high" | "critical";
  attackTechniqueIds: string[];
  exactProcessTarget: { pid: number; startedAtEpochSeconds: number } | null;
};

export type OperationalAlertResponseState = AgentCommandState | "available" | "unavailable" | "not_requested";

export type OperationalAlert = {
  fingerprint: string;
  title: string;
  summary: string;
  severity: TelemetrySeverity;
  status: OperationalAlertStatus;
  occurrenceCount: number;
  firstObservedAt: string;
  lastObservedAt: string;
  userId?: string;
  userCanonicalId?: string;
  userDisplayName?: string;
  userAuthority?: "iam" | "endpoint_only";
  userLinkState?: "linked" | "unlinked" | "review";
  deviceId?: string;
  agentId?: string;
  processName?: string;
  destination?: string;
  fileName?: string;
  usbLabel?: string;
  ownerId?: string;
  note?: string;
  suppressedUntil?: string;
  incidentId?: string;
  eventIds: string[];
  correlationIds: string[];
  source: string;
  truthState: DataTruthState;
  evidenceAvailability: "structured" | "legacy" | "expected_unavailable";
  detectionEvidence?: OperationalAlertEvidenceSummary;
  responseState: OperationalAlertResponseState;
};

export type OperationalAlertCenterData = {
  generatedAt: string;
  source: "Native Agent telemetry + PostgreSQL alert state";
  alerts: OperationalAlert[];
  summary: {
    total: number;
    open: number;
    critical: number;
    high: number;
    investigating: number;
    resolved: number;
    suppressed: number;
  };
};
