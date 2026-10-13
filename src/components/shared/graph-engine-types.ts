export type GraphTone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "ai";

export type GraphLayout =
  | "force"
  | "radial"
  | "hierarchical"
  | "attack_path"
  | "timeline"
  | "identity_access"
  | "device_relationships"
  | "evidence_flow"
  | "configuration";

export type GraphEntityType =
  | "user"
  | "device"
  | "agent"
  | "application"
  | "process"
  | "file"
  | "ip"
  | "domain"
  | "software"
  | "vulnerability"
  | "network"
  | "policy"
  | "alert"
  | "incident"
  | "ai"
  | "action"
  | "provider"
  | "generic";

export type GraphEvidenceOrigin =
  | "observed"
  | "rule"
  | "policy"
  | "ai"
  | "analyst"
  | "provider";

export type GraphNode = {
  id: string;
  label: string;
  subtitle?: string;
  group?: string;
  entityType?: GraphEntityType;
  tone?: GraphTone;
  x?: number;
  y?: number;
  meta?: string;
  technicalId?: string;
  source?: string;
  observedAt?: string;
  pinned?: boolean;
  riskScore?: number;
  criticality?: "tier0" | "tier1" | "tier2" | "tier3" | "unclassified";
  criticalitySource?: "explicit" | "inherited" | "unclassified";
  evidenceCount?: number;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  label?: string;
  tone?: GraphTone;
  strength?: number;
  evidenceSource?: string;
  observedAt?: string;
  origin?: GraphEvidenceOrigin;
  verified?: boolean;
  confidence?: number;
};

export type EvidenceFilter = "all" | "verified" | "ai";
