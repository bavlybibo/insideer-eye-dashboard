import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Sql } from "postgres";

import { getCorrelationId } from "@/lib/api/request";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope, withServiceAccountKeyRls } from "@/repositories/postgres-insider-risk/rls";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import {
  SERVICE_ACCOUNT_ALLOWED_PERMISSIONS,
  type ApiServiceAccount,
  type ApiServiceAccountCredential,
  type ServiceAccountPermission,
} from "@/types/enterprise-security";
import type { EntityScope } from "@/types/tenancy";

const allowed = new Set<string>(SERVICE_ACCOUNT_ALLOWED_PERMISSIONS);
const MAX_TTL_DAYS = 90;

function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqualHex(expected: string, actual: string) {
  try {
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(actual, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function mapAccount(row: Record<string, unknown>): ApiServiceAccount {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
    name: String(row.name),
    description: String(row.description ?? ""),
    state: row.state as ApiServiceAccount["state"],
    permissions: (row.permissions ?? []) as ServiceAccountPermission[],
    ownerId: String(row.owner_id),
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCredential(row: Record<string, unknown>): ApiServiceAccountCredential {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
    serviceAccountId: String(row.service_account_id),
    keyId: String(row.key_id),
    secretPrefix: String(row.secret_prefix),
    issuedAt: String(row.issued_at),
    expiresAt: String(row.expires_at),
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : undefined,
    revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
    rotatedFromId: row.rotated_from_id ? String(row.rotated_from_id) : undefined,
    createdBy: String(row.created_by),
  };
}

function validatePermissions(values: readonly string[]) {
  const unique = [...new Set(values)];
  if (!unique.length) throw new Error("At least one read-only service-account permission is required.");
  for (const permission of unique)
    if (!allowed.has(permission)) throw new Error(`Service accounts cannot receive permission ${permission}.`);
  return unique as ServiceAccountPermission[];
}

function ttlExpiry(ttlDays: number) {
  if (!Number.isInteger(ttlDays) || ttlDays < 1 || ttlDays > MAX_TTL_DAYS)
    throw new Error(`Credential TTL must be between 1 and ${MAX_TTL_DAYS} days.`);
  return new Date(Date.now() + ttlDays * 86_400_000).toISOString();
}

async function issueCredential(
  tx: Sql,
  scope: EntityScope,
  accountId: string,
  actorId: string,
  ttlDays: number,
  rotatedFromId?: string,
) {
  const now = new Date().toISOString();
  const keyId = `sak_${randomBytes(10).toString("base64url")}`;
  const secret = randomBytes(32).toString("base64url");
  const token = `ie_sa_${keyId}.${secret}`;
  const credentialId = `sac_${crypto.randomUUID()}`;
  const expiresAt = ttlExpiry(ttlDays);
  await tx`
    insert into api_service_account_credentials (
      id, tenant_id, organization_id, environment_id, service_account_id, key_id,
      secret_hash, secret_prefix, issued_at, expires_at, rotated_from_id, created_by
    ) values (
      ${credentialId}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${accountId}, ${keyId},
      ${hashSecret(secret)}, ${secret.slice(0, 6)}, ${now}, ${expiresAt}, ${rotatedFromId ?? null}, ${actorId}
    )
  `;
  return { token, keyId, credentialId, expiresAt };
}

export async function listServiceAccounts(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const accounts = await tx<Record<string, unknown>[]>`select * from api_service_accounts order by created_at desc`;
    const credentials = await tx<Record<string, unknown>[]>`
      select id, tenant_id, organization_id, environment_id, service_account_id, key_id, secret_prefix,
             issued_at, expires_at, last_used_at, revoked_at, rotated_from_id, created_by
      from api_service_account_credentials order by issued_at desc
    `;
    return { accounts: accounts.map(mapAccount), credentials: credentials.map(mapCredential) };
  });
}

export async function createServiceAccount(
  scope: EntityScope,
  input: { name: string; description?: string; permissions: string[]; ttlDays: number },
  actorId: string,
  request?: Request,
) {
  const sql = getPostgresClient();
  const permissions = validatePermissions(input.permissions);
  const now = new Date().toISOString();
  const id = `sa_${crypto.randomUUID()}`;
  const issued = await withRlsScope(sql, scope, async (tx) => {
    await tx`
      insert into api_service_accounts (id, tenant_id, organization_id, environment_id, name, description, state, permissions, owner_id, created_at, updated_at)
      values (${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.name.trim()},${input.description?.trim() ?? ""},'active',${tx.json(permissions)},${actorId},${now},${now})
    `;
    return issueCredential(tx, scope, id, actorId, input.ttlDays);
  });
  await recordSecurityAuditEvent({
    ...scope,
    type: "service_account.created",
    actorId,
    actorType: "user",
    targetId: id,
    correlationId: request ? getCorrelationId(request) : crypto.randomUUID(),
    outcome: "success",
    details: { name: input.name.trim(), permissions: permissions.length, expiresAt: issued.expiresAt },
  });
  return { id, token: issued.token, keyId: issued.keyId, expiresAt: issued.expiresAt, tokenShownOnce: true };
}

export async function rotateServiceAccountCredential(
  scope: EntityScope,
  serviceAccountId: string,
  ttlDays: number,
  actorId: string,
  request?: Request,
) {
  const sql = getPostgresClient();
  const result = await withRlsScope(sql, scope, async (tx) => {
    const accounts = await tx<
      { id: string; state: string }[]
    >`select id,state from api_service_accounts where id=${serviceAccountId} for update`;
    if (!accounts[0] || accounts[0].state !== "active")
      throw new Error("An active service account is required for credential rotation.");
    const current = await tx<{ id: string }[]>`
      select id from api_service_account_credentials where service_account_id=${serviceAccountId} and revoked_at is null and expires_at > now() order by issued_at desc limit 1
    `;
    const issued = await issueCredential(tx, scope, serviceAccountId, actorId, ttlDays, current[0]?.id);
    if (current[0]) await tx`update api_service_account_credentials set revoked_at=now() where id=${current[0].id}`;
    await tx`update api_service_accounts set updated_at=now() where id=${serviceAccountId}`;
    return issued;
  });
  await recordSecurityAuditEvent({
    ...scope,
    type: "service_account.credential_rotated",
    actorId,
    actorType: "user",
    targetId: serviceAccountId,
    correlationId: request ? getCorrelationId(request) : crypto.randomUUID(),
    outcome: "success",
    details: { keyId: result.keyId, expiresAt: result.expiresAt },
  });
  return { token: result.token, keyId: result.keyId, expiresAt: result.expiresAt, tokenShownOnce: true };
}

export async function setServiceAccountState(
  scope: EntityScope,
  serviceAccountId: string,
  state: "active" | "disabled",
  actorId: string,
  reason: string,
) {
  const sql = getPostgresClient();
  await withRlsScope(sql, scope, async (tx) => {
    const result =
      await tx`update api_service_accounts set state=${state},updated_at=now() where id=${serviceAccountId}`;
    if (!result.count) throw new Error("Service account not found.");
    if (state === "disabled")
      await tx`update api_service_account_credentials set revoked_at=coalesce(revoked_at,now()) where service_account_id=${serviceAccountId}`;
  });
  await recordSecurityAuditEvent({
    ...scope,
    type: `service_account.${state}`,
    actorId,
    actorType: "user",
    targetId: serviceAccountId,
    correlationId: crypto.randomUUID(),
    outcome: "success",
    details: { reason },
  });
}

export async function authenticateServiceAccountToken(token: string) {
  const match = /^ie_sa_(sak_[A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{20,})$/u.exec(token);
  if (!match) return null;
  const keyId = match[1];
  const secret = match[2];
  if (!keyId || !secret) return null;
  const sql = getPostgresClient();
  const credential = await withServiceAccountKeyRls(sql, keyId, async (tx) => {
    const rows = await tx<
      Record<string, unknown>[]
    >`select * from api_service_account_credentials where key_id=${keyId} limit 1`;
    return rows[0] ?? null;
  });
  if (!credential || credential.revoked_at || new Date(String(credential.expires_at)).getTime() <= Date.now())
    return null;
  if (!safeEqualHex(String(credential.secret_hash), hashSecret(secret))) return null;
  const credentialId = String(credential.id);
  const serviceAccountId = String(credential.service_account_id);
  const scope = {
    tenantId: String(credential.tenant_id),
    organizationId: String(credential.organization_id),
    environmentId: String(credential.environment_id),
  };
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      Record<string, unknown>[]
    >`select * from api_service_accounts where id=${serviceAccountId} and state='active' limit 1`;
    if (!rows[0]) return null;
    const account = mapAccount(rows[0]);
    await tx`update api_service_account_credentials set last_used_at=now() where id=${credentialId}`;
    await tx`update api_service_accounts set last_used_at=now() where id=${account.id}`;
    return account;
  });
}
