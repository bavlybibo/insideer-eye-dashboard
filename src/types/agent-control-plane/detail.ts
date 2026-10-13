import type {
  AgentControlPlaneProviderMode,
  AgentRuntimeTruthState,
} from "@/types/agent-control-plane/common";
import type {
  AgentCommand,
  AgentCommandTimelineEvent,
} from "@/types/agent-control-plane/commands";
import type {
  StoredAgentEnrollment,
} from "@/types/agent-control-plane/enrollment";
import type { StoredAgentHeartbeat } from "@/types/agent-control-plane/heartbeat";
import type {
  AgentIdentity,
  ManagedAgentRecord,
  StoredAgentCredential,
} from "@/types/agent-control-plane/identity";
import type {
  AgentPolicyDocument,
  AgentPrivacyReceipt,
} from "@/types/agent-control-plane/policy";
import type { NormalizedTelemetryEvent, SecurityAuditEvent } from "@/types/insider-risk";

export type AgentDetail = {
  agent: ManagedAgentRecord;
  heartbeats: StoredAgentHeartbeat[];
  events: NormalizedTelemetryEvent[];
  policy: AgentPolicyDocument;
  commands: AgentCommand[];
  commandEvents: AgentCommandTimelineEvent[];
  privacyReceipt: AgentPrivacyReceipt;
  runtime: {
    source: string;
    providerMode: AgentControlPlaneProviderMode;
    truthState: AgentRuntimeTruthState;
    dataFreshness: string;
    lastObservedAt?: string;
    externalServiceConnected: boolean;
    contractVersion: "agent-control-v1";
  };
};

export type AgentControlPlaneStoreState = {
  enrollments: StoredAgentEnrollment[];
  agents: ManagedAgentRecord[];
  credentials: StoredAgentCredential[];
  heartbeats: StoredAgentHeartbeat[];
  commands: AgentCommand[];
  commandEvents: AgentCommandTimelineEvent[];
  auditEvents: SecurityAuditEvent[];
};
