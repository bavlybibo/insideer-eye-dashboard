import type {
  AgentCapabilityId,
  AgentIntegrityState,
  AgentSensorState,
} from "@/types/agent-control-plane/common";
import type { EntityScope } from "@/types/tenancy";

export type AgentHeartbeatSensor = {
  id: AgentCapabilityId;
  state: AgentSensorState;
  lastObservedAt?: string;
  lastError?: string;
  fidelity?: "native_live" | "reconciliation" | "unavailable" | "starting" | string;
  quality?: import("@/types/agent-control-plane/common").AgentSensorQuality;
};

export type AgentEnterpriseHeartbeat = {
  healthScore: number;
  healthState: string;
  performanceState: string;
  tamperState: string;
  updateRing: string;
  updateState: string;
  transportState: string;
  deploymentState: string;
  hardeningState?: string;
};

export type UsbDeviceInventoryItemV1 = {
  deviceHash: string;
  vendorId?: string;
  productId?: string;
  label: string;
  deviceClass: string;
  isStorage: boolean;
  approved: boolean;
  connected: boolean;
  effectiveAccess: string;
  lastSeenAt: string;
};

export type UsbDeviceInventoryV1 = {
  schemaVersion: "1.0";
  observedAt: string;
  provider: "windows_device_inventory";
  fidelity: "bounded_reconciliation";
  devices: UsbDeviceInventoryItemV1[];
};

type HeartbeatTruthReceipt = {
  protocol: string;
  receiptId?: string;
  correlationId?: string;
  authorityVersion?: string;
  authorityBundleSha256?: string;
  receivedAt: string;
  expiresAt?: string;
};

type HeartbeatOperationalTruth = {
  state: "live" | "cached" | "delayed" | "degraded" | "unavailable" | "demo" | "simulated" | "inferred";
  source: string;
  authority: "endpoint_runtime" | "control_plane" | "policy_engine" | "endpoint_queue" | "provider" | "derived" | "demo";
  provenance: "direct_observation" | "local_integrity_verification" | "authority_receipt" | "policy_authority_receipt" | "transport_authenticated" | "provider_attestation" | "derived" | "demo_fixture" | "simulated" | "unknown";
  freshness: "current" | "aging" | "stale" | "unknown";
  observedAt?: string;
  verifiedAt?: string;
  freshUntil?: string;
  confidence?: number;
  completeness?: number;
  detail?: string;
  correlationId?: string;
  receipt?: HeartbeatTruthReceipt;
};

type HeartbeatHealthScore = {
  scoreId: string;
  label: string;
  value?: number;
  state: string;
  authority: HeartbeatOperationalTruth["authority"];
  reasons: string[];
  calculatedAt?: string;
};

export type AgentHeartbeatSemanticSnapshot = {
  authorityVersion: string;
  authorityBundleSha256: string;
  truth: {
    schemaVersion: "1.1";
    localRuntime: HeartbeatOperationalTruth;
    centralSync: HeartbeatOperationalTruth;
    policy: HeartbeatOperationalTruth;
    queue: HeartbeatOperationalTruth;
    provider: HeartbeatOperationalTruth;
    generatedAt?: string;
  };
  health: {
    schemaVersion: "1.0";
    protectionPosture: HeartbeatHealthScore;
    runtimeHealth: HeartbeatHealthScore;
  };
  privacy: {
    schemaVersion: "1.1";
    evidenceSnapshotsEnabled: boolean;
    evidenceCaptureScope: string;
    attendedRemoteSupportAvailable: boolean;
    clipboardMetadataEnabled: boolean;
    foregroundApplicationMetadataEnabled: boolean;
    rawContentCollection: boolean;
  };
};

export type AgentHeartbeatInput = {
  schemaVersion: "1.0" | "1.1" | "1.2" | "1.3";
  heartbeatId: string;
  observedAt: string;
  agent: { version: string; uptimeSeconds: number; restartCount: number; capabilities?: AgentCapabilityId[] };
  resources: {
    cpuPercent: number;
    memoryBytes: number;
    adaptiveMode?: "normal" | "incident" | "conserve" | "recovery" | string;
    queueUtilizationPercent?: number;
  };
  policy: { id: string; version: string; state: "acknowledged" | "pending" | "failed" };
  telemetry: { queueDepth: number; lastEventAt?: string };
  integrity: { state: AgentIntegrityState; queueHeadHash?: string };
  clock: { skewSeconds: number };
  sensors: AgentHeartbeatSensor[];
  enterprise?: AgentEnterpriseHeartbeat;
  endpointOperations?: {
    deviceHealthScore: number;
    deviceHealthState: string;
    appHealthState: string;
    patchState: string;
    missingSecurityUpdates?: number;
    softwareDriftCount?: number;
    selfHealingState: string;
    selfHealingSuccesses24h: number;
  };
  sessionPresence?: EndpointSessionPresence[];
  usbInventory?: UsbDeviceInventoryV1;
  semantics?: AgentHeartbeatSemanticSnapshot;
  lastError?: string | null;
};

type SessionPresenceFields = {
  schemaVersion: "1.0";
  sessionId: number;
  userSidHash?: string;
  resolvedUser?: string;
  connectionState:
    | "active"
    | "connected"
    | "connect_query"
    | "shadow"
    | "disconnected"
    | "idle"
    | "reset"
    | "down"
    | "init"
    | "unknown";
  lockState: "locked" | "unlocked" | "unknown";
  startedAt?: string;
  lastTransitionAt: string;
  observedAt: string;
};

export type EndpointSessionPresence = SessionPresenceFields & (
  | { provider: "windows_scm_wts"; providerState: "native_event_reconciled" | "reconciled"; sessionType: "console" | "rdp" | "other" }
  | { provider: "linux_logind"; providerState: "observed"; sessionType: "console" | "other" }
);

export type HeartbeatAuthorityReceipt = {
  schemaVersion: "1.1";
  protocol: "authority-bound-v2";
  receiptId: string;
  heartbeatId: string;
  correlationId: string;
  authorityVersion: "1.5";
  authorityBundleSha256: string;
  receivedAt: string;
  expiresAt: string;
};

export type StoredAgentHeartbeat = EntityScope & AgentHeartbeatInput & {
  id: string;
  agentId: string;
  receivedAt: string;
};
