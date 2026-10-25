export type DecisionSeverity = "critical" | "high" | "medium" | "low";

export type DecisionLifecycleState =
  | "detected"
  | "correlated"
  | "evidence_gathering"
  | "assigned"
  | "under_review"
  | "approval_required"
  | "approved"
  | "scheduled"
  | "executing"
  | "verification_required"
  | "verified"
  | "resolved"
  | "rejected"
  | "deferred"
  | "failed"
  | "rolled_back"
  | "expired"
  | "accepted_risk"
  | "false_positive"
  | "cancelled"
  | "blocked";

export type DecisionUrgency = "immediate" | "today" | "this_week" | "planned";
export type BusinessImpact = "critical" | "high" | "medium" | "low";
export type Reversibility = "fully_reversible" | "partially_reversible" | "irreversible";
export type TelemetryState =
  | "live"
  | "delayed"
  | "partial"
  | "offline"
  | "unknown"
  | "no_telemetry"
  | "demo"
  | "simulated"
  | "cached";
export type EvidenceConfidence = "high" | "medium" | "low";
export type ApprovalState = "not_required" | "pending" | "approved" | "rejected" | "expired";
export type DecisionOutcomeState =
  | "not_measured"
  | "measurement_pending"
  | "verified"
  | "partially_verified"
  | "failed"
  | "rolled_back"
  | "inconclusive";

export type DomainErrorCode =
  | "VERSION_CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "VALIDATION_ERROR"
  | "PERMISSION_DENIED"
  | "PROVIDER_UNAVAILABLE"
  | "REQUEST_ALREADY_EXISTS"
  | "RESOURCE_NOT_FOUND"
  | "AGENT_NOT_FOUND";

export type ScopeReference = {
  tenantId: string;
  organizationId: string;
  environmentId: string;
  label?: string;
};

export type ActorReference = {
  id: string;
  displayName: string;
  type: "user" | "service" | "system" | "team";
  role?: string;
};

export type ProviderReference = {
  id: string;
  label: string;
  mode: "mock" | "demo" | "api" | "unavailable";
  state: TelemetryState;
  lastUpdatedAt?: string;
};

export type EntityReference = {
  id: string;
  type:
    | "user"
    | "device"
    | "application"
    | "service"
    | "network_segment"
    | "destination"
    | "data_store"
    | "control"
    | "vulnerability"
    | "incident"
    | "decision"
    | "approval"
    | "job"
    | "department";
  label: string;
  subtitle?: string;
  href?: string;
  riskScore?: number;
};

