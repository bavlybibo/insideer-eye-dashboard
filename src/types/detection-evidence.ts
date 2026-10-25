import type { EntityScope } from "@/types/tenancy";

export const detectionEvidenceIntegrityStates = [
  "verified",
  "unverified",
  "mismatch",
  "unsupported",
] as const;
export type DetectionEvidenceIntegrityState = (typeof detectionEvidenceIntegrityStates)[number];

export const detectionEvidenceCompletenessStates = [
  "complete",
  "partial",
  "provider_limited",
  "simulated",
] as const;
export type DetectionEvidenceCompleteness = (typeof detectionEvidenceCompletenessStates)[number];

export const detectionMissingEvidenceReasons = [
  "source_truth_delayed",
  "source_truth_partial",
  "simulated_source",
  "provider_truth_unavailable",
  "provider_starting",
  "provider_degraded",
  "provider_unavailable",
  "coverage_partial",
  "coverage_unknown",
  "coverage_unavailable",
  "provider_loss_recorded",
  "provider_restart_recorded",
  "quality_timestamp_unavailable",
] as const;
export type DetectionMissingEvidenceReason = (typeof detectionMissingEvidenceReasons)[number];

export type DetectionAttackMappingV1 = {
  techniqueId: string;
  techniqueName: string;
  tacticId: string;
  tacticName: string;
  confidence: number;
  evidenceBasis: string;
};

export type DetectionRiskFactorV1 = {
  id: string;
  label: string;
  delta: number;
  reason: string;
  evidence: string;
};

export type DetectionEntityIdV1 = {
  kind: "device" | "user" | "process" | "parent_process" | "file" | "destination" | "removable_device";
  id: string;
};

export type DetectionProviderQualityV1 = {
  providerId: string;
  providerState: "starting" | "active" | "degraded" | "error" | "disabled" | "not_supported";
  collectionMode: "starting" | "native_event" | "native_wake_reconciled" | "reconciliation" | "filesystem_notify" | "session_bridge" | "polling_metadata" | "internal_runtime" | "composite" | "simulated" | "unavailable";
  coverage: "full" | "partial" | "unavailable" | "unknown";
  coverageScope: string;
  lossCounter: number;
  restartCounter: number;
  qualityObservedAt?: string;
};

export type DetectionEvidenceV1 = {
  evidenceId: string;
  schemaVersion: "1.0";
  createdAt: string;
  contentSha256: string;
  sourceEventId: string;
  agentSessionId?: string;
  sourceSequenceNumber?: number;
  causalityId?: string;
  ruleId: string;
  ruleVersion: string;
  ruleMode: "disabled" | "audit" | "warn" | "block";
  matched: boolean;
  riskScore: number;
  riskLevel: "normal" | "guarded" | "elevated" | "high" | "critical";
  category: string;
  action: string;
  outcome: string;
  kind: "event" | "state" | "finding" | "control";
  dataset: string;
  attackMappings: DetectionAttackMappingV1[];
  matchedFactors: string[];
  riskFactors: DetectionRiskFactorV1[];
  entityIds: DetectionEntityIdV1[];
  truthState: "provider_observed" | "simulated" | "delayed" | "partial";
  providerQuality: DetectionProviderQualityV1;
  observationTime: string;
  completeness: DetectionEvidenceCompleteness;
  missingEvidence: DetectionMissingEvidenceReason[];
  privacyBoundary: string;
  screenshotEvidenceIds: string[];
};

export type DetectionEvidenceRecord = EntityScope & DetectionEvidenceV1 & {
  evidenceEventId: string;
  alertEventId: string;
  integrityState: "verified";
  ingestedAt: string;
};

export type DetectionEvidencePersistenceResult = {
  status: "created" | "duplicate";
  evidence: DetectionEvidenceRecord;
};


