import type { EvidenceConfidence, TelemetryState } from "@/types/decision-control-plane/core";

export type EvidenceSource = {
  id: string;
  provider: string;
  sourceType: "agent" | "identity" | "network" | "policy" | "cloud" | "analyst" | "ai";
  state: TelemetryState;
  updatedAt: string;
  delay?: string;
  coverage: number;
  confidence: number;
  permissions?: "complete" | "partial" | "missing";
};

export type EvidenceItem = {
  id: string;
  title: string;
  summary: string;
  sourceId: string;
  observedAt: string;
  eventAt?: string;
  collectedAt?: string;
  confidence: EvidenceConfidence;
  status:
    | "available"
    | "missing"
    | "conflicting"
    | "requested"
    | "verified"
    | "stale"
    | "unverified"
    | "rejected";
  provenance: string;
  integrityHash?: string;
  artifactReference?: string;
  retentionState?: "active" | "expiring" | "expired" | "unknown";
  chainOfCustodyReference?: string;
  analystValidationState?: "pending" | "validated" | "rejected";
  entityIds: string[];
};

export type MissingEvidenceRequirement = EvidenceItem & {
  status: "missing" | "requested";
};

export type ConflictingEvidenceItem = EvidenceItem & {
  status: "conflicting";
  conflictingSourceIds?: string[];
  resolutionState?: "open" | "resolved";
  resolutionReason?: string;
};

export type DecisionEvidence = {
  readinessScore: number;
  completeness: number;
  available: EvidenceItem[];
  supporting?: EvidenceItem[];
  missing: MissingEvidenceRequirement[];
  conflicting: ConflictingEvidenceItem[];
  stale?: EvidenceItem[];
  unverified?: EvidenceItem[];
  rejected?: EvidenceItem[];
  sourceStates: EvidenceSource[];
  lastEvaluatedAt: string;
};

export type DecisionEvidenceSummary = DecisionEvidence;

