import type {
  AgentCapabilityId,
  AgentControlPlaneProviderMode,
  AgentIntegrityState,
  AgentSensorSnapshot,
} from "@/types/agent-control-plane/common";
import type { EntityScope } from "@/types/tenancy";

export type StoredAgentCredential = EntityScope & {
  id: string;
  agentId: string;
  keyId: string;
  secretHash: string;
  secretPrefix: string;
  issuedAt: string;
  expiresAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
  rotationNumber: number;
};

export type AgentIdentity = EntityScope & {
  agentId: string;
  credentialId: string;
  keyId: string;
  deviceId: string;
  status: "enabled" | "disabled";
  providerMode: AgentControlPlaneProviderMode;
};

export type ManagedAgentRecord = EntityScope & {
  id: string;
  deviceId: string;
  enrollmentId: string;
  hostname: string;
  os: "windows" | "linux" | "macos";
  architecture: "x64" | "arm64";
  channel: "stable" | "preview" | "extended";
  version: string;
  latestVersion: string;
  status: "healthy" | "attention" | "offline" | "outdated" | "enrolling" | "unenrolled";
  enabled: boolean;
  healthScore: number;
  firstConnectedAt: string;
  lastHeartbeatAt?: string;
  lastEventAt?: string;
  policyId: string;
  policyVersion: string;
  policyState: "acknowledged" | "pending" | "failed" | "unassigned";
  telemetryState: "streaming" | "delayed" | "disabled" | "not_available";
  queuedTelemetryEvents: number;
  agentResources?: { cpuPercent: number; memoryBytes: number };
  departmentId: string;
  departmentName: string;
  siteId: string;
  siteName: string;
  owner: string;
  installationSource: "manual" | "mdm" | "image" | "api";
  capabilities: AgentCapabilityId[];
  sensorStates: AgentSensorSnapshot[];
  integrityState: AgentIntegrityState;
  queueIntegrityHash?: string;
  lastIntegrityVerifiedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
};
