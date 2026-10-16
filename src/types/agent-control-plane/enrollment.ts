import type { AgentCapabilityId } from "@/types/agent-control-plane/common";
import type { EntityScope } from "@/types/tenancy";

export type AgentEnrollmentPersistenceState =
  | "draft"
  | "contract_generated"
  | "awaiting_deployment"
  | "waiting_for_heartbeat"
  | "connected"
  | "expired"
  | "cancelled"
  | "failed";

export type StoredAgentEnrollment = EntityScope & {
  id: string;
  state: AgentEnrollmentPersistenceState;
  hostname: string;
  os: "windows" | "linux" | "macos";
  architecture: "x64" | "arm64";
  channel: "stable" | "preview" | "extended";
  policyId: string;
  departmentId: string;
  departmentName: string;
  siteId: string;
  siteName: string;
  enrollmentMethod: "manual" | "mdm" | "golden_image" | "api";
  tokenHash: string;
  tokenPrefix: string;
  expiresAt: string;
  consumedAt?: string;
  cancelledAt?: string;
  failedAt?: string;
  requestedBy: string;
  reason: string;
  idempotencyKey: string;
  auditReference: string;
  lastTransitionAt: string;
  createdAt: string;
  updatedAt: string;
};

export type AgentEnrollmentBootstrapContract = EntityScope & {
  id: string;
  state: AgentEnrollmentPersistenceState;
  enrollmentToken?: string;
  tokenPrefix: string;
  expiresAt: string;
  apiBaseUrl: string;
  command: string;
  os: StoredAgentEnrollment["os"];
  architecture: StoredAgentEnrollment["architecture"];
  channel: StoredAgentEnrollment["channel"];
  policyId: string;
  departmentId: string;
  siteId: string;
  auditReference: string;
  contractVersion: "agent-control-v1";
  checksum: string;
  certificateMode: "bearer_credential";
  rawTokenAvailable: boolean;
  createdAt: string;
};

export type AgentEnrollmentExchangeInput = {
  schemaVersion: "1.0";
  enrollmentId: string;
  enrollmentToken: string;
  device: {
    deviceId: string;
    hostname: string;
    os: "windows" | "linux" | "macos";
    architecture: "x64" | "arm64";
  };
  agent: {
    version: string;
    channel: "stable" | "preview" | "extended";
    capabilities: AgentCapabilityId[];
  };
  observedAt: string;
};

export type AgentEnrollmentExchange = {
  scope: EntityScope;
  agentId: string;
  deviceId: string;
  credential: string;
  credentialExpiresAt: string;
  heartbeatIntervalSeconds: number;
  commandPollIntervalSeconds: number;
  eventBatchMaximum: number;
  policy: { id: string; version: string };
  serverTime: string;
  contractVersion: "agent-control-v1";
};
