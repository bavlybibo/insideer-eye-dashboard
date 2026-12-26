import type { ProviderRuntimeMetadata } from "@/types/provider";
import type { EntityScope } from "@/types/tenancy";
import type {
  AgentCommand,
  AgentControlPlaneProviderMode,
  AgentDetail,
  AgentIntegrityState,
  AgentSensorSnapshot,
} from "@/types/agent-control-plane";

export type AgentOperatingSystem = "windows" | "linux" | "macos";
export type AgentArchitecture = "x64" | "arm64";
export type AgentChannel = "stable" | "preview" | "extended";
export type AgentFleetStatus = "healthy" | "attention" | "offline" | "outdated" | "enrolling" | "unenrolled";
export type AgentTelemetryState = "streaming" | "delayed" | "disabled" | "not_available";
export type AgentPolicyState = "acknowledged" | "pending" | "failed" | "unassigned";
export type AgentEnrollmentState =
  | "draft"
  | "contract_generated"
  | "awaiting_deployment"
  | "waiting_for_heartbeat"
  | "connected"
  | "expired"
  | "cancelled"
  | "failed";

export type AgentServiceState =
  | "connected"
  | "connecting"
  | "degraded"
  | "unavailable"
  | "not_configured"
  | "authentication_failed";

export type AgentFleetSummary = EntityScope &
  ProviderRuntimeMetadata & {
    installed: number;
    healthy: number;
    attention: number;
    offline: number;
    outdated: number;
    enrolling: number;
    coveragePercent: number;
    latestStableVersion: string;
    latestStableVersions?: Partial<Record<AgentOperatingSystem, string>>;
    heartbeatFreshnessSeconds: number;
    policyAcknowledgementPercent: number;
    telemetryCoveragePercent: number;
    serviceState: AgentServiceState;
    calculatedAt: string;
  };

export type ManagedAgent = EntityScope & {
  id: string;
  deviceId: string;
  hostname: string;
  os: AgentOperatingSystem;
  architecture: AgentArchitecture;
  channel: AgentChannel;
  version: string;
  latestVersion: string;
  status: AgentFleetStatus;
  healthScore: number;
  lastHeartbeatAt?: string;
  heartbeatAgeSeconds?: number;
  policyId?: string;
  policyName?: string;
  policyVersion?: string;
  policyState: AgentPolicyState;
  telemetryState: AgentTelemetryState;
  telemetryLastEventAt?: string;
  queuedTelemetryEvents: number;
  agentResources?: { cpuPercent: number; memoryBytes: number };
  department: string;
  site: string;
  owner: string;
  installationSource: "manual" | "mdm" | "image" | "api";
  lastError?: string;
  firstConnectedAt?: string;
  integrityState?: AgentIntegrityState;
  sensorStates?: AgentSensorSnapshot[];
  queueIntegrityHash?: string;
  lastIntegrityVerifiedAt?: string;
  capabilities?: string[];
};

export type AgentEnrollmentOption = EntityScope & {
  id: string;
  label: string;
};

export type AgentEnrollmentRequest = {
  os: AgentOperatingSystem;
  architecture: AgentArchitecture;
  channel: AgentChannel;
  hostname?: string;
  policyId: string;
  departmentId: string;
  siteId: string;
  environmentId: string;
  enrollmentMethod: "manual" | "mdm" | "golden_image" | "api";
  expiresInMinutes: number;
  reason: string;
  idempotencyKey: string;
};

export type AgentEnrollmentContract = EntityScope & {
  id: string;
  state: AgentEnrollmentState;
  enrollmentToken?: string;
  tokenPrefix: string;
  rawTokenAvailable: boolean;
  expiresAt: string;
  apiBaseUrl: string;
  command: string;
  os: AgentOperatingSystem;
  architecture: AgentArchitecture;
  channel: AgentChannel;
  checksum: string;
  certificateMode: "bearer_credential";
  policyId: string;
  departmentId: string;
  siteId: string;
  createdAt: string;
  auditReference: string;
  contractVersion: "agent-control-v1";
};

export type AgentEnrollmentRecord = EntityScope & {
  id: string;
  hostname: string;
  os: AgentOperatingSystem;
  architecture: AgentArchitecture;
  state: AgentEnrollmentState;
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  lastTransitionAt: string;
  department: string;
  site: string;
  policy: string;
  deploymentMethod: string;
  auditReference: string;
  failureReason?: string;
  tokenPrefix?: string;
  rawTokenAvailable?: boolean;
};

export type AgentRelease = EntityScope & {
  id: string;
  version: string;
  channel: AgentChannel;
  os: AgentOperatingSystem;
  architecture: AgentArchitecture;
  releasedAt: string;
  supportEndsAt: string;
  adoptionPercent: number;
  mandatory: boolean;
  signatureStatus: "verified" | "pending" | "failed";
  artifactState: "available" | "awaiting_repository" | "retired";
};

export type BackendReadinessStatus = "ready" | "partial" | "blocked" | "external_dependency";

export type AgentBackendReadinessItem = EntityScope & {
  id: string;
  area: string;
  status: BackendReadinessStatus;
  owner: "frontend" | "backend_core" | "agent_team" | "platform";
  contract: string;
  authentication: string;
  endpoint?: string;
  currentState: string;
  requiredBeforeProduction: string[];
};

export type AgentBackendReadiness = EntityScope &
  ProviderRuntimeMetadata & {
    overall: BackendReadinessStatus;
    contractVersion: string;
    apiGatewayReady: boolean;
    runtimeValidationReady: boolean;
    auditPreparationReady: boolean;
    externalAgentServiceConnected: boolean;
    items: AgentBackendReadinessItem[];
    blockers: string[];
    nextIntegrationSteps: string[];
    generatedAt: string;
  };

export type AgentEnrollmentConfiguration = EntityScope & {
  monitoringOnly?: boolean;
  supportedOs: AgentOperatingSystem[];
  supportedArchitectures: AgentArchitecture[];
  supportedChannels: AgentChannel[];
  policies: AgentEnrollmentOption[];
  departments: AgentEnrollmentOption[];
  sites: AgentEnrollmentOption[];
  defaultPolicyId: string;
  defaultDepartmentId: string;
  defaultSiteId: string;
  heartbeatTimeoutSeconds: number;
  contractExpiryOptions: number[];
  secureStorageNotice: string;
};

export type AgentManagementWorkspaceData = EntityScope &
  ProviderRuntimeMetadata & {
    summary: AgentFleetSummary;
    agents: ManagedAgent[];
    enrollments: AgentEnrollmentRecord[];
    releases: AgentRelease[];
    commands: AgentCommand[];
    activeProviderMode: AgentControlPlaneProviderMode;
    environmentLabel: string;
    readiness: AgentBackendReadiness;
    enrollment: AgentEnrollmentConfiguration;
    service: {
      state: AgentServiceState;
      label: string;
      contractVersion: string;
      capabilities: string[];
      lastObservedAt: string;
    };
  };

export type AgentEnrollmentActionRequest = {
  action: "cancel" | "check_status" | "regenerate_contract";
  enrollmentId: string;
  reason: string;
  idempotencyKey: string;
};

export type { AgentDetail };
