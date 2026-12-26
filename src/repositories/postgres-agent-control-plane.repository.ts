import "server-only";

import type { Sql } from "postgres";

import type { AgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository";
import {
  findCredentialByKeyId,
  getAgent,
  getAgentByDeviceId,
  getAgentById,
  getLatestCredentialForAgent,
  getPolicy,
  insertHeartbeat,
  listAgents,
  listHeartbeats,
  revokeCredential,
  updateAgent,
  updateCredentialUsage,
} from "@/repositories/postgres-agent/agent-store";
import {
  createAuditEvent,
  createCommand,
  commitCommandResult,
  getCommand,
  listCommandEvents,
  listCommands,
  listDeliverableCommands,
  transitionCommand,
} from "@/repositories/postgres-agent/command-store";
import {
  consumeEnrollmentAndCreateAgent,
  createEnrollment,
  findEnrollmentById,
  findEnrollmentByIdempotency,
  listEnrollments,
  updateEnrollment,
} from "@/repositories/postgres-agent/enrollment-store";
import type {
  AgentAuthorityReceiptRecord,
  AgentCommand,
  AgentCommandTimelineEvent,
  AgentCommandResultCommit,
  ManagedAgentRecord,
  StoredAgentCredential,
  StoredAgentEnrollment,
  StoredAgentHeartbeat,
} from "@/types/agent-control-plane";
import { insertAuthorityReceipt } from "@/repositories/postgres-agent/authority-receipt-store";
import type { SecurityAuditEvent } from "@/types/insider-risk";
import {
  findDeviceCredentialByFingerprint,
  updateDeviceCredentialUsage,
} from "@/repositories/postgres-agent/device-credential-store";
import {
  withAgentCredentialRls,
  withAgentDeviceCredentialRls,
  withAgentDeviceFingerprintRls,
  withAgentEnrollmentRls,
  withAgentIdentityRls,
  withAgentKeyRls,
  withRlsScope,
} from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";

export class PostgresAgentControlPlaneRepository implements AgentControlPlaneRepository {
  readonly providerMode = "postgres" as const;

  constructor(private readonly sql: Sql) {}

  createEnrollment(enrollment: StoredAgentEnrollment) {
    return withRlsScope(this.sql, enrollment, (tx) => createEnrollment(tx, enrollment));
  }

  findEnrollmentById(enrollmentId: string) {
    return withAgentEnrollmentRls(this.sql, enrollmentId, (tx) => findEnrollmentById(tx, enrollmentId));
  }

  findEnrollmentByIdempotency(scope: EntityScope, idempotencyKey: string) {
    return withRlsScope(this.sql, scope, (tx) => findEnrollmentByIdempotency(tx, scope, idempotencyKey));
  }

  listEnrollments(scope: EntityScope, limit?: number) {
    return withRlsScope(this.sql, scope, (tx) => listEnrollments(tx, scope, limit));
  }

  updateEnrollment(enrollment: StoredAgentEnrollment) {
    return withRlsScope(this.sql, enrollment, (tx) => updateEnrollment(tx, enrollment));
  }

  consumeEnrollmentAndCreateAgent(input: {
    enrollment: StoredAgentEnrollment;
    agent: ManagedAgentRecord;
    deviceFingerprint?: string;
    credential: StoredAgentCredential;
  }) {
    return withRlsScope(this.sql, input.enrollment, (tx) => consumeEnrollmentAndCreateAgent(tx, input));
  }

  getAgent(scope: EntityScope, agentId: string) {
    return withRlsScope(this.sql, scope, (tx) => getAgent(tx, scope, agentId));
  }

  getAgentById(agentId: string) {
    return withAgentIdentityRls(this.sql, agentId, (tx) => getAgentById(tx, agentId));
  }

  getAgentByDeviceId(scope: EntityScope, deviceId: string) {
    return withRlsScope(this.sql, scope, (tx) => getAgentByDeviceId(tx, scope, deviceId));
  }

  listAgents(scope: EntityScope, limit?: number) {
    return withRlsScope(this.sql, scope, (tx) => listAgents(tx, scope, limit));
  }

  updateAgent(agent: ManagedAgentRecord) {
    return withRlsScope(this.sql, agent, (tx) => updateAgent(tx, agent));
  }

  findCredentialByKeyId(keyId: string) {
    return withAgentKeyRls(this.sql, keyId, (tx) => findCredentialByKeyId(tx, keyId));
  }

  getLatestCredentialForAgent(scope: EntityScope, agentId: string) {
    return withRlsScope(this.sql, scope, (tx) => getLatestCredentialForAgent(tx, scope, agentId));
  }

  updateCredentialUsage(credentialId: string, usedAt: string) {
    return withAgentCredentialRls(this.sql, credentialId, (tx) => updateCredentialUsage(tx, credentialId, usedAt));
  }

  revokeCredential(scope: EntityScope, agentId: string, revokedAt: string) {
    return withRlsScope(this.sql, scope, (tx) => revokeCredential(tx, scope, agentId, revokedAt));
  }

  findDeviceCredentialByFingerprint(fingerprintSha256: string) {
    return withAgentDeviceFingerprintRls(this.sql, fingerprintSha256, (tx) =>
      findDeviceCredentialByFingerprint(tx, fingerprintSha256),
    );
  }

  updateDeviceCredentialUsage(credentialId: string) {
    return withAgentDeviceCredentialRls(this.sql, credentialId, (tx) => updateDeviceCredentialUsage(tx, credentialId));
  }

  insertHeartbeat(heartbeat: StoredAgentHeartbeat) {
    return withRlsScope(this.sql, heartbeat, (tx) => insertHeartbeat(tx, heartbeat));
  }

  listHeartbeats(scope: EntityScope, agentId: string, limit?: number) {
    return withRlsScope(this.sql, scope, (tx) => listHeartbeats(tx, scope, agentId, limit));
  }

  insertAuthorityReceipt(receipt: AgentAuthorityReceiptRecord) {
    return withRlsScope(this.sql, receipt, (tx) => insertAuthorityReceipt(tx, receipt));
  }

  getPolicy(scope: EntityScope, agentId: string) {
    return withRlsScope(this.sql, scope, (tx) => getPolicy(tx, scope, agentId));
  }

  createCommand(command: AgentCommand, event: AgentCommandTimelineEvent) {
    return withRlsScope(this.sql, command, (tx) => createCommand(tx, command, event));
  }

  getCommand(scope: EntityScope, commandId: string) {
    return withRlsScope(this.sql, scope, (tx) => getCommand(tx, scope, commandId));
  }

  listCommands(scope: EntityScope, agentId?: string, limit?: number) {
    return withRlsScope(this.sql, scope, (tx) => listCommands(tx, scope, agentId, limit));
  }

  listDeliverableCommands(agentId: string, after?: string, limit?: number, deliveryLeaseSeconds?: number) {
    return withAgentIdentityRls(this.sql, agentId, (tx) =>
      listDeliverableCommands(tx, agentId, after, limit, deliveryLeaseSeconds),
    );
  }

  transitionCommand(input: {
    commandId: string;
    agentId: string;
    expectedVersion: number;
    next: AgentCommand;
    event: AgentCommandTimelineEvent;
  }) {
    return withAgentIdentityRls(this.sql, input.agentId, (tx) => transitionCommand(tx, input));
  }

  commitCommandResult(input: AgentCommandResultCommit) {
    return withRlsScope(this.sql, input.initial, async (tx) => {
      await tx`select set_config('app.agent_id', ${input.initial.agentId}, true)`;
      return commitCommandResult(tx, input);
    });
  }

  listCommandEvents(scope: EntityScope, commandId?: string, agentId?: string) {
    return withRlsScope(this.sql, scope, (tx) => listCommandEvents(tx, scope, commandId, agentId));
  }

  createAuditEvent(event: SecurityAuditEvent) {
    return createAuditEvent(this.sql, event);
  }
}
