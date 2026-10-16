import "server-only";

import { randomUUID } from "node:crypto";

import { normalizeFingerprintSha256, type StoredAgentDeviceCredential } from "@/lib/agents/device-identity-core";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";

function credentialId() {
  return `agent_device_cred_${randomUUID().replaceAll("-", "")}`;
}

function boundedDays(value: number | undefined) {
  const days = Math.trunc(value ?? 90);
  if (!Number.isFinite(days) || days < 1 || days > 365)
    throw new Error("Device certificate lifetime must be between 1 and 365 days.");
  return days;
}

function boundedGraceSeconds(value: number | undefined) {
  const seconds = Math.trunc(value ?? 0);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 900)
    throw new Error("Device certificate rotation grace must be between 0 and 900 seconds.");
  return seconds;
}

export async function issueAgentDeviceCredential(
  scope: EntityScope,
  input: {
    agentId: string;
    deviceId: string;
    fingerprintSha256: string;
    certificateSerial?: string;
    expiresInDays?: number;
    protocolCapabilities?: string[];
  },
) {
  const fingerprint = normalizeFingerprintSha256(input.fingerprintSha256);
  if (!fingerprint) throw new Error("Device certificate SHA-256 fingerprint is invalid.");
  const days = boundedDays(input.expiresInDays);
  const id = credentialId();
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const agent = await tx<{ id: string; device_id: string }[]>`
      select id,device_id from managed_agents where id=${input.agentId} and device_id=${input.deviceId} limit 1`;
    if (!agent[0]) throw new Error("Agent/device binding was not found in the authorized scope.");
    const existing = await tx<{ id: string }[]>`
      select id from agent_device_credentials where agent_id=${input.agentId}
        and status='active' and revoked_at is null and expires_at>now() limit 1 for update`;
    if (existing[0]) throw new Error("Agent already has an active device certificate identity; rotate it instead.");
    const capabilities = [...new Set(input.protocolCapabilities ?? ["agent-api-v1"])].slice(0, 32);
    const rows = await tx<{ record: StoredAgentDeviceCredential }[]>`
      insert into agent_device_credentials
        (id,agent_id,device_id,tenant_id,organization_id,environment_id,fingerprint_sha256,certificate_serial,status,expires_at,protocol_capabilities,record)
      values (
        ${id},${input.agentId},${input.deviceId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${fingerprint},${input.certificateSerial?.trim() || null},'active',
        now()+(${days} * interval '1 day'),${capabilities},
        jsonb_build_object('id',${id},'agentId',${input.agentId},'deviceId',${input.deviceId},'tenantId',${scope.tenantId},'organizationId',${scope.organizationId},'environmentId',${scope.environmentId},'fingerprintSha256',${fingerprint},'certificateSerial',${input.certificateSerial?.trim() || null},'status','active','issuedAt',now()::text,'expiresAt',(now()+(${days} * interval '1 day'))::text,'protocolCapabilities',to_jsonb(${capabilities}::text[]))
      ) returning record`;
    return rows[0]?.record;
  });
}

export async function rotateAgentDeviceCredential(
  scope: EntityScope,
  input: {
    agentId: string;
    deviceId: string;
    fingerprintSha256: string;
    certificateSerial?: string;
    graceSeconds?: number;
    expiresInDays?: number;
    protocolCapabilities?: string[];
  },
) {
  const fingerprint = normalizeFingerprintSha256(input.fingerprintSha256);
  if (!fingerprint) throw new Error("Device certificate SHA-256 fingerprint is invalid.");
  const graceSeconds = boundedGraceSeconds(input.graceSeconds);
  const days = boundedDays(input.expiresInDays);
  const id = credentialId();
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const current = await tx<{ id: string; record: StoredAgentDeviceCredential }[]>`
      select id,record from agent_device_credentials where agent_id=${input.agentId} and device_id=${input.deviceId}
        and status='active' and revoked_at is null and expires_at>now() order by issued_at desc limit 1 for update`;
    const old = current[0];
    if (!old) throw new Error("Agent has no active device certificate identity to rotate.");
    const capabilities = [
      ...new Set(input.protocolCapabilities ?? old.record.protocolCapabilities ?? ["agent-api-v1"]),
    ].slice(0, 32);
    await tx`
      update agent_device_credentials
      set status='rotated',rotated_at=now(),grace_until=now()+(${graceSeconds} * interval '1 second'),
          record=record || jsonb_build_object('status','rotated','rotatedAt',now()::text,'graceUntil',(now()+(${graceSeconds} * interval '1 second'))::text)
      where id=${old.id}`;
    const rows = await tx<{ record: StoredAgentDeviceCredential }[]>`
      insert into agent_device_credentials
        (id,agent_id,device_id,tenant_id,organization_id,environment_id,fingerprint_sha256,certificate_serial,status,expires_at,protocol_capabilities,record)
      values (
        ${id},${input.agentId},${input.deviceId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${fingerprint},${input.certificateSerial?.trim() || null},'active',
        now()+(${days} * interval '1 day'),${capabilities},
        jsonb_build_object('id',${id},'agentId',${input.agentId},'deviceId',${input.deviceId},'tenantId',${scope.tenantId},'organizationId',${scope.organizationId},'environmentId',${scope.environmentId},'fingerprintSha256',${fingerprint},'certificateSerial',${input.certificateSerial?.trim() || null},'status','active','issuedAt',now()::text,'expiresAt',(now()+(${days} * interval '1 day'))::text,'protocolCapabilities',to_jsonb(${capabilities}::text[]))
      ) returning record`;
    return rows[0]?.record;
  });
}

export async function revokeAgentDeviceCredential(scope: EntityScope, credentialIdInput: string) {
  const id = credentialIdInput.trim();
  if (!/^agent_device_cred_[a-f0-9]{32}$/.test(id)) throw new Error("Device credential identifier is invalid.");
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: StoredAgentDeviceCredential }[]>`
      update agent_device_credentials
      set status='revoked',revoked_at=coalesce(revoked_at,now()),grace_until=now(),
          record=record || jsonb_build_object('status','revoked','revokedAt',coalesce(revoked_at,now())::text,'graceUntil',now()::text)
      where id=${id} returning record`;
    if (!rows[0]) throw new Error("Device credential was not found in the authorized scope.");
    return rows[0].record;
  });
}
