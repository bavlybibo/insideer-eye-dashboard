import type {
  AgentAuthorityReceiptRecord,
  AgentCommand,
  AgentCommandTimelineEvent,
  AgentCommandResultCommit,
  AgentControlPlaneProviderMode,
  AgentPolicyDocument,
  ManagedAgentRecord,
  StoredAgentCredential,
  StoredAgentEnrollment,
  StoredAgentHeartbeat,
} from "@/types/agent-control-plane";
import type { SecurityAuditEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";
import type { StoredAgentDeviceCredential } from "@/lib/agents/device-identity-core";

export interface AgentControlPlaneRepository {
  readonly providerMode: AgentControlPlaneProviderMode;

  createEnrollment(record: StoredAgentEnrollment): Promise<{ created: boolean; record: StoredAgentEnrollment }>;
  findEnrollmentById(enrollmentId: string): Promise<StoredAgentEnrollment | null>;
  findEnrollmentByIdempotency(scope: EntityScope, idempotencyKey: string): Promise<StoredAgentEnrollment | null>;
  listEnrollments(scope: EntityScope, limit?: number): Promise<StoredAgentEnrollment[]>;
  updateEnrollment(record: StoredAgentEnrollment): Promise<StoredAgentEnrollment>;
  consumeEnrollmentAndCreateAgent(input: {
    enrollment: StoredAgentEnrollment;
    agent: ManagedAgentRecord;
    deviceFingerprint?: string;
    credential: StoredAgentCredential;
  }): Promise<{ enrollment: StoredAgentEnrollment; agent: ManagedAgentRecord; credential: StoredAgentCredential }>;

  getAgent(scope: EntityScope, agentId: string): Promise<ManagedAgentRecord | null>;
  getAgentById(agentId: string): Promise<ManagedAgentRecord | null>;
  getAgentByDeviceId(scope: EntityScope, deviceId: string): Promise<ManagedAgentRecord | null>;
  listAgents(scope: EntityScope, limit?: number): Promise<ManagedAgentRecord[]>;
  updateAgent(agent: ManagedAgentRecord): Promise<ManagedAgentRecord>;

  findCredentialByKeyId(keyId: string): Promise<StoredAgentCredential | null>;
  getLatestCredentialForAgent(scope: EntityScope, agentId: string): Promise<StoredAgentCredential | null>;
  updateCredentialUsage(credentialId: string, usedAt: string): Promise<boolean>;
  revokeCredential(scope: EntityScope, agentId: string, revokedAt: string): Promise<void>;
  findDeviceCredentialByFingerprint(fingerprintSha256: string): Promise<StoredAgentDeviceCredential | null>;
  updateDeviceCredentialUsage(credentialId: string): Promise<void>;

  insertHeartbeat(heartbeat: StoredAgentHeartbeat): Promise<{ created: boolean; heartbeat: StoredAgentHeartbeat }>;
  listHeartbeats(scope: EntityScope, agentId: string, limit?: number): Promise<StoredAgentHeartbeat[]>;
  insertAuthorityReceipt(receipt: AgentAuthorityReceiptRecord): Promise<AgentAuthorityReceiptRecord>;

  getPolicy(scope: EntityScope, agentId: string): Promise<AgentPolicyDocument | null>;

  createCommand(
    command: AgentCommand,
    event: AgentCommandTimelineEvent,
  ): Promise<{ created: boolean; command: AgentCommand }>;
  getCommand(scope: EntityScope, commandId: string): Promise<AgentCommand | null>;
  listCommands(scope: EntityScope, agentId?: string, limit?: number): Promise<AgentCommand[]>;
  listDeliverableCommands(
    agentId: string,
    after?: string,
    limit?: number,
    deliveryLeaseSeconds?: number,
  ): Promise<AgentCommand[]>;
  transitionCommand(input: {
    commandId: string;
    agentId: string;
    expectedVersion: number;
    next: AgentCommand;
    event: AgentCommandTimelineEvent;
  }): Promise<AgentCommand>;
  commitCommandResult(input: AgentCommandResultCommit): Promise<AgentCommand>;
  listCommandEvents(scope: EntityScope, commandId?: string, agentId?: string): Promise<AgentCommandTimelineEvent[]>;

  createAuditEvent(event: SecurityAuditEvent): Promise<SecurityAuditEvent>;
}
