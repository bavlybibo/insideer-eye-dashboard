import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { toJsonValue } from "@/lib/json-value";

import { getPostgresProviderAdminClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { RemediationProviderCapability } from "@/types/remediation-provider";
import type { EntityScope } from "@/types/tenancy";

const MAX_EXPIRY_DAYS = 365;
const MAX_ROTATION_GRACE_SECONDS = 15 * 60;

type ProviderCredentialRow = {
  provider_id: string;
  credential_id: string;
  tenant_id: string;
  organization_id: string | null;
  environment_id: string | null;
  capabilities: string[];
  created_at: string;
  expires_at: string;
  rotated_at: string | null;
  grace_until: string | null;
  revoked_at: string | null;
  last_authenticated_at: string | null;
  description: string | null;
};

function boundedInteger(value: number | undefined, fallback: number, minimum: number, maximum: number) {
  const normalized = Math.trunc(value ?? fallback);
  if (!Number.isFinite(normalized) || normalized < minimum || normalized > maximum) {
    throw new Error(`Value must be an integer between ${minimum} and ${maximum}.`);
  }
  return normalized;
}

function assertProviderId(providerId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{2,79}$/.test(providerId)) throw new Error("Provider ID has an invalid format.");
  return providerId;
}

function normalizeCapabilities(values: RemediationProviderCapability[]) {
  const capabilities = [...new Set(values)].filter(
    (value): value is RemediationProviderCapability => value === "patch" || value === "privilege",
  );
  if (!capabilities.length) throw new Error("At least one remediation provider capability is required.");
  return capabilities;
}

function makeCredential() {
  const credentialId = randomBytes(12).toString("base64url");
  const secret = randomBytes(32).toString("base64url");
  const credential = `ieprov_${credentialId}.${secret}`;
  return { credentialId, credential, digest: createHash("sha256").update(credential).digest("hex") };
}

function eventId() {
  return `prov_evt_${randomUUID().replaceAll("-", "")}`;
}

function publicRecord(row: ProviderCredentialRow) {
  const status = row.revoked_at ? "revoked" : row.rotated_at ? "rotation_grace" : "active";
  return {
    providerId: row.provider_id,
    credentialId: row.credential_id,
    tenantId: row.tenant_id,
    organizationId: row.organization_id ?? undefined,
    environmentId: row.environment_id ?? undefined,
    capabilities: row.capabilities.filter(
      (value): value is RemediationProviderCapability => value === "patch" || value === "privilege",
    ),
    status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    rotatedAt: row.rotated_at ?? undefined,
    graceUntil: row.grace_until ?? undefined,
    revokedAt: row.revoked_at ?? undefined,
    lastAuthenticatedAt: row.last_authenticated_at ?? undefined,
    description: row.description ?? undefined,
  };
}

async function appendLifecycleEvent(
  tx: Sql,
  scope: EntityScope,
  input: {
    providerId: string;
    credentialId?: string;
    actorId: string;
    action: "issued" | "rotated" | "revoked";
    result: "success" | "failed";
    metadata?: Record<string, unknown>;
  },
) {
  await tx`insert into remediation_provider_identity_events
    (event_id,provider_id,credential_id,tenant_id,organization_id,environment_id,actor_id,action,result,metadata)
    values (${eventId()},${input.providerId},${input.credentialId ?? null},${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.actorId},${input.action},${input.result},${tx.json(toJsonValue(input.metadata ?? {}))})`;
}

export async function listRemediationProviderCredentials(scope: EntityScope) {
  const sql = getPostgresProviderAdminClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<ProviderCredentialRow[]>`
      select provider_id,credential_id,tenant_id,organization_id,environment_id,capabilities,
        created_at::text,expires_at::text,rotated_at::text,grace_until::text,revoked_at::text,last_authenticated_at::text,description
      from remediation_provider_identities
      order by created_at desc
      limit 500`;
    return rows.map(publicRecord);
  });
}

export async function issueRemediationProviderCredential(
  scope: EntityScope,
  actorId: string,
  input: {
    providerId: string;
    capabilities: RemediationProviderCapability[];
    expiresInDays?: number;
    description?: string;
  },
) {
  const providerId = assertProviderId(input.providerId.trim());
  const capabilities = normalizeCapabilities(input.capabilities);
  const expiresInDays = boundedInteger(input.expiresInDays, 90, 1, MAX_EXPIRY_DAYS);
  const generated = makeCredential();
  const sql = getPostgresProviderAdminClient();
  const record = await withRlsScope(sql, scope, async (tx) => {
    const active = await tx<{ credential_id: string }[]>`
      select credential_id from remediation_provider_identities
      where provider_id=${providerId}
        and revoked_at is null and expires_at > now()
        and (rotated_at is null or grace_until > now())
      limit 1 for update`;
    if (active[0])
      throw new Error(
        "Provider already has an active credential; use rotation instead of issuing a parallel credential.",
      );
    const rows = await tx<ProviderCredentialRow[]>`
      insert into remediation_provider_identities
        (provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at,description)
      values (${providerId},${generated.credentialId},${generated.digest},${scope.tenantId},${scope.organizationId},${scope.environmentId},${capabilities},now()+(${expiresInDays} * interval '1 day'),${input.description?.trim() || null})
      returning provider_id,credential_id,tenant_id,organization_id,environment_id,capabilities,
        created_at::text,expires_at::text,rotated_at::text,grace_until::text,revoked_at::text,last_authenticated_at::text,description`;
    const row = rows[0];
    if (!row) throw new Error("Provider credential issuance did not return a persisted identity.");
    await appendLifecycleEvent(tx, scope, {
      providerId,
      credentialId: generated.credentialId,
      actorId,
      action: "issued",
      result: "success",
      metadata: { capabilities, expiresInDays },
    });
    return publicRecord(row);
  });
  return { ...record, credential: generated.credential, credentialShownOnce: true as const };
}

export async function rotateRemediationProviderCredential(
  scope: EntityScope,
  actorId: string,
  providerIdInput: string,
  input: { graceSeconds?: number; expiresInDays?: number; description?: string },
) {
  const providerId = assertProviderId(providerIdInput.trim());
  const graceSeconds = boundedInteger(input.graceSeconds, 0, 0, MAX_ROTATION_GRACE_SECONDS);
  const expiresInDays = boundedInteger(input.expiresInDays, 90, 1, MAX_EXPIRY_DAYS);
  const generated = makeCredential();
  const sql = getPostgresProviderAdminClient();
  const record = await withRlsScope(sql, scope, async (tx) => {
    const existing = await tx<ProviderCredentialRow[]>`
      select provider_id,credential_id,tenant_id,organization_id,environment_id,capabilities,
        created_at::text,expires_at::text,rotated_at::text,grace_until::text,revoked_at::text,last_authenticated_at::text,description
      from remediation_provider_identities
      where provider_id=${providerId} and revoked_at is null and expires_at > now()
        and (rotated_at is null or grace_until > now())
      order by created_at desc
      limit 1 for update`;
    const current = existing[0];
    if (!current) throw new Error("Provider has no active credential to rotate.");
    if (graceSeconds === 0) {
      await tx`update remediation_provider_identities set rotated_at=now(),grace_until=now(),revoked_at=now() where credential_id=${current.credential_id}`;
    } else {
      await tx`update remediation_provider_identities set rotated_at=now(),grace_until=now()+(${graceSeconds} * interval '1 second') where credential_id=${current.credential_id}`;
    }
    const rows = await tx<ProviderCredentialRow[]>`
      insert into remediation_provider_identities
        (provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at,rotated_from_credential_id,description)
      values (${providerId},${generated.credentialId},${generated.digest},${current.tenant_id},${current.organization_id},${current.environment_id},${current.capabilities},now()+(${expiresInDays} * interval '1 day'),${current.credential_id},${input.description?.trim() || current.description})
      returning provider_id,credential_id,tenant_id,organization_id,environment_id,capabilities,
        created_at::text,expires_at::text,rotated_at::text,grace_until::text,revoked_at::text,last_authenticated_at::text,description`;
    const row = rows[0];
    if (!row) throw new Error("Provider credential rotation did not return a persisted identity.");
    await appendLifecycleEvent(tx, scope, {
      providerId,
      credentialId: generated.credentialId,
      actorId,
      action: "rotated",
      result: "success",
      metadata: { rotatedFromCredentialId: current.credential_id, graceSeconds, expiresInDays },
    });
    return publicRecord(row);
  });
  return { ...record, credential: generated.credential, credentialShownOnce: true as const };
}

export async function revokeRemediationProviderCredential(
  scope: EntityScope,
  actorId: string,
  providerIdInput: string,
  credentialId: string,
  reason: string,
) {
  const providerId = assertProviderId(providerIdInput.trim());
  const normalizedCredentialId = credentialId.trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(normalizedCredentialId)) throw new Error("Credential ID has an invalid format.");
  const sql = getPostgresProviderAdminClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<ProviderCredentialRow[]>`
      update remediation_provider_identities
      set revoked_at=coalesce(revoked_at,now()), grace_until=least(coalesce(grace_until,now()),now())
      where provider_id=${providerId} and credential_id=${normalizedCredentialId}
      returning provider_id,credential_id,tenant_id,organization_id,environment_id,capabilities,
        created_at::text,expires_at::text,rotated_at::text,grace_until::text,revoked_at::text,last_authenticated_at::text,description`;
    const row = rows[0];
    if (!row) throw new Error("Provider credential was not found in the authorized scope.");
    await appendLifecycleEvent(tx, scope, {
      providerId,
      credentialId: normalizedCredentialId,
      actorId,
      action: "revoked",
      result: "success",
      metadata: { reason: reason.slice(0, 500) },
    });
    return publicRecord(row);
  });
}

export async function listRemediationProviderAudit(scope: EntityScope, providerIdInput?: string) {
  const sql = getPostgresProviderAdminClient();
  const providerId = providerIdInput ? assertProviderId(providerIdInput.trim()) : undefined;
  return withRlsScope(sql, scope, async (tx) => {
    const rows = providerId
      ? await tx<
          Record<string, unknown>[]
        >`select event_id,provider_id,credential_id,tenant_id,organization_id,environment_id,actor_id,action,capability,work_item_id,result,metadata,occurred_at from remediation_provider_identity_events where provider_id=${providerId} order by occurred_at desc limit 500`
      : await tx<
          Record<string, unknown>[]
        >`select event_id,provider_id,credential_id,tenant_id,organization_id,environment_id,actor_id,action,capability,work_item_id,result,metadata,occurred_at from remediation_provider_identity_events order by occurred_at desc limit 500`;
    return rows;
  });
}
