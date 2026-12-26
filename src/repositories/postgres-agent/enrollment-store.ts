import type { Sql } from "postgres";

import { RepositoryError } from "@/repositories/repository-error";
import { readRecord } from "@/repositories/postgres-agent/record";
import type {
  ManagedAgentRecord,
  StoredAgentCredential,
  StoredAgentEnrollment,
} from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export async function createEnrollment(sql: Sql, enrollment: StoredAgentEnrollment) {
  const rows = await sql<{ record: unknown }[]>`
    insert into agent_enrollments (
      id, tenant_id, organization_id, environment_id, state, hostname, os,
      architecture, channel, policy_id, department_id, site_id, enrollment_method,
      token_hash, token_prefix, expires_at, requested_by, reason, idempotency_key,
      audit_reference, last_transition_at, record, created_at, updated_at
    ) values (
      ${enrollment.id}, ${enrollment.tenantId}, ${enrollment.organizationId},
      ${enrollment.environmentId}, ${enrollment.state}, ${enrollment.hostname},
      ${enrollment.os}, ${enrollment.architecture}, ${enrollment.channel},
      ${enrollment.policyId}, ${enrollment.departmentId}, ${enrollment.siteId},
      ${enrollment.enrollmentMethod}, ${enrollment.tokenHash}, ${enrollment.tokenPrefix},
      ${enrollment.expiresAt}, ${enrollment.requestedBy}, ${enrollment.reason},
      ${enrollment.idempotencyKey}, ${enrollment.auditReference},
      ${enrollment.lastTransitionAt}, ${sql.json(enrollment)},
      ${enrollment.createdAt}, ${enrollment.updatedAt}
    )
    on conflict (tenant_id, idempotency_key) do nothing
    returning record
  `;

  if (rows[0]) {
    return { created: true, record: rows[0].record as StoredAgentEnrollment };
  }

  const existing = await findEnrollmentByIdempotency(sql, enrollment, enrollment.idempotencyKey);
  if (!existing) {
    throw new RepositoryError("IDEMPOTENCY_CONFLICT", "Enrollment idempotency conflict.");
  }
  return { created: false, record: existing };
}

export async function findEnrollmentById(sql: Sql, enrollmentId: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_enrollments where id = ${enrollmentId} limit 1
  `;
  return readRecord<StoredAgentEnrollment>(rows[0]);
}

export async function findEnrollmentByIdempotency(
  sql: Sql,
  scope: EntityScope,
  idempotencyKey: string,
) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_enrollments
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and idempotency_key = ${idempotencyKey}
    limit 1
  `;
  return readRecord<StoredAgentEnrollment>(rows[0]);
}

export async function listEnrollments(sql: Sql, scope: EntityScope, limit = 100) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_enrollments
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
    order by created_at desc
    limit ${limit}
  `;
  return rows.map((row) => row.record as StoredAgentEnrollment);
}

export async function updateEnrollment(sql: Sql, enrollment: StoredAgentEnrollment) {
  const rows = await sql<{ record: unknown }[]>`
    update agent_enrollments
    set state = ${enrollment.state}, consumed_at = ${enrollment.consumedAt ?? null},
        cancelled_at = ${enrollment.cancelledAt ?? null}, failed_at = ${enrollment.failedAt ?? null},
        last_transition_at = ${enrollment.lastTransitionAt}, updated_at = ${enrollment.updatedAt},
        record = ${sql.json(enrollment)}
    where tenant_id = ${enrollment.tenantId}
      and organization_id = ${enrollment.organizationId}
      and environment_id = ${enrollment.environmentId}
      and id = ${enrollment.id}
    returning record
  `;
  const updated = readRecord<StoredAgentEnrollment>(rows[0]);
  if (!updated) {
    throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Enrollment not found.");
  }
  return updated;
}

export async function consumeEnrollmentAndCreateAgent(
  sql: Sql,
  input: {
    enrollment: StoredAgentEnrollment;
    agent: ManagedAgentRecord;
    deviceFingerprint?: string;
    credential: StoredAgentCredential;
  },
) {
  // The repository factory already supplies an RLS-scoped transaction client.
  // Re-entering `begin` here breaks because transaction-scoped clients do not expose it.
  const tx = sql;
    const locked = await tx<{ record: unknown }[]>`
      select record from agent_enrollments where id = ${input.enrollment.id} for update
    `;
    const current = readRecord<StoredAgentEnrollment>(locked[0]);
    if (!current) {
      throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Enrollment not found.");
    }
    if (current.consumedAt || current.state === "connected") {
      throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Enrollment was already consumed.");
    }

    await tx`
      update agent_enrollments
      set state = ${input.enrollment.state}, consumed_at = ${input.enrollment.consumedAt ?? null},
          last_transition_at = ${input.enrollment.lastTransitionAt}, updated_at = ${input.enrollment.updatedAt},
          record = ${tx.json(input.enrollment)}
      where id = ${input.enrollment.id}
    `;

    const existingRows = await tx<{ record: unknown }[]>`
      select record from managed_agents
      where tenant_id = ${input.agent.tenantId}
        and organization_id = ${input.agent.organizationId}
        and environment_id = ${input.agent.environmentId}
        and device_id = ${input.agent.deviceId}
      limit 1
      for update
    `;
    const existingAgent = readRecord<ManagedAgentRecord>(existingRows[0]);

    if (existingAgent && input.deviceFingerprint) {
      throw new RepositoryError("IDEMPOTENCY_CONFLICT", "This device is already enrolled.");
    }
    if (existingAgent) {
      if (existingAgent.id !== input.agent.id) {
        throw new RepositoryError("IDEMPOTENCY_CONFLICT", "Endpoint identity changed during re-enrollment.");
      }
      await tx`
        update managed_agents
        set enrollment_id = ${input.agent.enrollmentId}, hostname = ${input.agent.hostname},
            os = ${input.agent.os}, architecture = ${input.agent.architecture},
            channel = ${input.agent.channel}, version = ${input.agent.version},
            latest_version = ${input.agent.latestVersion}, status = ${input.agent.status},
            health_score = ${input.agent.healthScore}, last_heartbeat_at = ${input.agent.lastHeartbeatAt ?? null},
            last_event_at = ${input.agent.lastEventAt ?? null}, policy_id = ${input.agent.policyId},
            policy_version = ${input.agent.policyVersion}, policy_state = ${input.agent.policyState},
            telemetry_state = ${input.agent.telemetryState},
            queued_telemetry_events = ${input.agent.queuedTelemetryEvents},
            department_id = ${input.agent.departmentId}, department_name = ${input.agent.departmentName},
            site_id = ${input.agent.siteId}, site_name = ${input.agent.siteName},
            owner = ${input.agent.owner}, installation_source = ${input.agent.installationSource},
            capabilities = ${tx.json(input.agent.capabilities)}, sensor_states = ${tx.json(input.agent.sensorStates)},
            integrity_state = ${input.agent.integrityState}, last_error = ${input.agent.lastError ?? null},
            record = ${tx.json(input.agent)}, updated_at = ${input.agent.updatedAt}
        where tenant_id = ${input.agent.tenantId} and id = ${input.agent.id}
      `;

      const activeCredentials = await tx<{ id: string; record: unknown }[]>`
        select id, record from agent_credentials
        where tenant_id = ${input.agent.tenantId}
          and organization_id = ${input.agent.organizationId}
          and environment_id = ${input.agent.environmentId}
          and agent_id = ${input.agent.id}
          and revoked_at is null
        for update
      `;
      const revokedAt = input.credential.issuedAt;
      for (const row of activeCredentials) {
        const stored = readRecord<StoredAgentCredential>(row);
        if (!stored) continue;
        const revoked = { ...stored, revokedAt };
        await tx`
          update agent_credentials
          set revoked_at = ${revokedAt}, record = ${tx.json(revoked)}
          where id = ${row.id}
        `;
      }
    } else {
      await tx`
        insert into managed_agents (
          id, device_id, enrollment_id, tenant_id, organization_id, environment_id,
          hostname, os, architecture, channel, version, latest_version, status,
          health_score, first_connected_at, last_heartbeat_at, last_event_at,
          policy_id, policy_version, policy_state, telemetry_state, queued_telemetry_events,
          department_id, department_name, site_id, site_name, owner, installation_source,
          capabilities, sensor_states, integrity_state, last_error, record, created_at, updated_at
        ) values (
          ${input.agent.id}, ${input.agent.deviceId}, ${input.agent.enrollmentId},
          ${input.agent.tenantId}, ${input.agent.organizationId}, ${input.agent.environmentId},
          ${input.agent.hostname}, ${input.agent.os}, ${input.agent.architecture},
          ${input.agent.channel}, ${input.agent.version}, ${input.agent.latestVersion},
          ${input.agent.status}, ${input.agent.healthScore}, ${input.agent.firstConnectedAt},
          ${input.agent.lastHeartbeatAt ?? null}, ${input.agent.lastEventAt ?? null},
          ${input.agent.policyId}, ${input.agent.policyVersion}, ${input.agent.policyState},
          ${input.agent.telemetryState}, ${input.agent.queuedTelemetryEvents},
          ${input.agent.departmentId}, ${input.agent.departmentName}, ${input.agent.siteId},
          ${input.agent.siteName}, ${input.agent.owner}, ${input.agent.installationSource},
          ${tx.json(input.agent.capabilities)}, ${tx.json(input.agent.sensorStates)},
          ${input.agent.integrityState}, ${input.agent.lastError ?? null},
          ${tx.json(input.agent)}, ${input.agent.createdAt}, ${input.agent.updatedAt}
        )
      `;
    }

    await tx`
      insert into agent_credentials (
        id, agent_id, tenant_id, organization_id, environment_id, key_id,
        secret_hash, secret_prefix, issued_at, expires_at, last_used_at,
        revoked_at, rotation_number, record
      ) values (
        ${input.credential.id}, ${input.credential.agentId}, ${input.credential.tenantId},
        ${input.credential.organizationId}, ${input.credential.environmentId},
        ${input.credential.keyId}, ${input.credential.secretHash}, ${input.credential.secretPrefix},
        ${input.credential.issuedAt}, ${input.credential.expiresAt},
        ${input.credential.lastUsedAt ?? null}, ${input.credential.revokedAt ?? null},
        ${input.credential.rotationNumber}, ${tx.json(input.credential)}
      )
    `;

  // Same scoped transaction as token consumption. A duplicate certificate aborts both.
  if (input.deviceFingerprint) {
    const a = input.agent;
    const device = {
      id: "agent_device_cred_" + crypto.randomUUID().replaceAll("-", ""),
      tenantId: a.tenantId, organizationId: a.organizationId, environmentId: a.environmentId,
      agentId: a.id, deviceId: a.deviceId, fingerprintSha256: input.deviceFingerprint,
      status: "active", issuedAt: input.credential.issuedAt, expiresAt: input.credential.expiresAt,
      protocolCapabilities: ["agent-api-v1"],
    };
    await tx`insert into agent_device_credentials
      (id, agent_id, device_id, tenant_id, organization_id, environment_id, fingerprint_sha256,
       status, issued_at, expires_at, protocol_capabilities, record)
      values (${device.id}, ${a.id}, ${a.deviceId}, ${a.tenantId}, ${a.organizationId}, ${a.environmentId},
        ${device.fingerprintSha256}, 'active', ${device.issuedAt}, ${device.expiresAt},
        array['agent-api-v1'], ${tx.json(device)})`;
  }
  return input;
}
