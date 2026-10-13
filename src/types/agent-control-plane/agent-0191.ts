import type { EntityScope } from "@/types/tenancy";

export const technicianCapabilities = [
  "view_device_health",
  "view_agent_health",
  "view_network_diagnostics",
  "view_support_context",
  "view_security_summary",
  "view_app_health",
  "view_patch_software",
  "run_self_healing",
  "manage_patch_software",
  "run_connection_test",
  "collect_diagnostics",
  "refresh_policy",
  "restart_agent",
] as const;
export type TechnicianCapability = (typeof technicianCapabilities)[number];

export type FleetPerformanceReport = {
  schemaVersion: "fleet-performance-v1";
  deviceId: string;
  agentVersion: string;
  adaptiveMode: "normal" | "incident" | "conserve" | "recovery";
  cpuPercent: number;
  memoryBytes: number;
  queueDepth: number;
  queueUtilizationPercent: number;
  lowPriorityCycleDivisor: number;
  shedLowPriorityCycles: number;
  highPriorityLatencyTargetMs: number;
  sensorActive: number;
  sensorDegraded: number;
  observedAt: string;
};

export type DeviceHealthView = {
  score: number;
  state: string;
  cpuPercent: number;
  memoryPercent: number;
  diskFreePercent?: number;
  uptimeSeconds: number;
  rebootPending: boolean;
  networkState: string;
  reasons: string[];
  observedAt?: string;
};

export type EndpointOperationsView = {
  schemaVersion: "endpoint-operations-v1";
  enabled: boolean;
  policySource: string;
  mode: "observe" | "manage";
  deviceHealth: DeviceHealthView;
  appHealth: {
    state: string;
    monitoredApps: number;
    degradedApps: number;
    resourcePressureApps: number;
    reliabilityDataState: string;
    crashEvents24h?: number;
    topApps: Array<Record<string, unknown>>;
    observedAt?: string;
  };
  patchManagement: Record<string, unknown> & { state?: string; provider?: string; providerState?: string; ring?: string; executionTruth?: string };
  softwareManagement: Record<string, unknown> & { state?: string; provider?: string; providerState?: string; pendingActions?: number; driftCount?: number };
  selfHealing: Record<string, unknown> & { enabled?: boolean; state?: string; mode?: string; successes24h?: number };
  lastRefreshedAt?: string;
};

export type EndpointOperationsAction = EntityScope & {
  actionId: string;
  agentId: string;
  kind: "patch_scan" | "patch_install" | "software_install" | "software_update" | "software_uninstall" | "self_heal";
  action: string;
  target: string;
  reason: string;
  actor: string;
  provider: string;
  state: "queued" | "delivered" | "verification_pending" | "verified" | "completed" | "provider_required" | "suppressed" | "escalated" | "failed" | "cancelled";
  createdAt: string;
  requestedAt: string;
  requiresProviderAttestation: boolean;
  deliveredAt?: string;
  observedAt?: string;
  summary?: string;
  providerAttested?: boolean;
  reportedState?: string;
  executionTruth?: "agent_reported" | "provider_reported" | "independently_verified";
  verificationState?: "pending" | "verified" | "not_applicable";
  verificationEvidence?: string;
};

export type EvidenceSnapshot = EntityScope & {
  evidenceId: string;
  agentId: string;
  deviceId: string;
  alertId: string;
  sourceEventId?: string;
  causalityId?: string;
  ruleId: string;
  triggerSeverity: "high" | "critical";
  riskScore: number;
  capturedAt: string;
  offsetSeconds: number;
  width: number;
  height: number;
  displayCount: number;
  sha256: string;
  sizeBytes: number;
  retentionUntil: string;
  privacyState: string;
  foregroundProcess?: string;
  transport: "jpeg-evidence-v1";
  storedAt: string;
};

export type TechnicianIdentity = {
  technicianId: string;
  displayName: string;
  role: string;
  team: string;
  identityVerified: boolean;
  authenticationProvider: string;
  assurance: string;
};

export type TechnicianTrustEnvelope = {
  algorithm: "ed25519";
  keyId: string;
  nonce: string;
  audienceDeviceId: string;
  issuedAt: string;
  signature: string;
};

export type TechnicianAccessView = EntityScope & {
  state: "locked" | "challenge_pending" | "authorized" | "expired" | "revoked" | "failed";
  provider: string;
  challengeId?: string;
  challengeCode?: string;
  challengeExpiresAt?: string;
  sessionId?: string;
  technician?: TechnicianIdentity;
  requestedCapabilities: TechnicianCapability[];
  capabilities: TechnicianCapability[];
  grantedAt?: string;
  expiresAt?: string;
  idleTimeoutSeconds: number;
  lastActivityAt?: string;
  scopeDeviceId: string;
  scopeDescription: string;
  reason?: string;
  trust?: TechnicianTrustEnvelope;
  auditEntries: Array<{ id: string; eventType: string; actor: string; observedAt: string; summary: string }>;
};

export type Agent0191OperationalSnapshot = {
  fleetPerformance?: FleetPerformanceReport;
  endpointOperations?: EndpointOperationsView;
  evidenceSnapshots: EvidenceSnapshot[];
  technicianAccess?: TechnicianAccessView;
};
