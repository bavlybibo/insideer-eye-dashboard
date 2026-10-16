import "server-only";

import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

import { getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import {
  evaluateProviderCredentialLifecycle,
  providerScopeAllows,
} from "@/services/remediation/provider-identity-core";
import type { RemediationProviderCapability, RemediationProviderIdentity } from "@/types/remediation-provider";

export type { RemediationProviderCapability, RemediationProviderIdentity } from "@/types/remediation-provider";

type ProviderIdentityRow = {
  provider_id: string;
  credential_id: string;
  credential_sha256: string;
  tenant_id: string;
  organization_id: string | null;
  environment_id: string | null;
  capabilities: string[];
  expires_at: string;
  rotated_at: string | null;
  grace_until: string | null;
  revoked_at: string | null;
};

export function remediationProviderConfigured() {
  return process.env.ENDPOINT_REMEDIATION_PROVIDER_AUTH_MODE === "scoped_database";
}

function providerCredential(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(ieprov_([A-Za-z0-9_-]{8,80})\.[A-Za-z0-9_-]{32,256})$/i);
  return match ? { raw: match[1]!, credentialId: match[2]! } : null;
}

async function recordProviderAuthEvent(row: ProviderIdentityRow, result: "success" | "denied", reason?: string) {
  const sql = getPostgresSchedulerClient();
  await sql`insert into remediation_provider_identity_events
    (event_id,provider_id,credential_id,tenant_id,organization_id,environment_id,actor_id,action,result,metadata)
    values (${`prov_evt_${randomUUID().replaceAll("-", "")}`},${row.provider_id},${row.credential_id},${row.tenant_id},${row.organization_id},${row.environment_id},${`provider:${row.provider_id}`},${result === "success" ? "authenticated" : "authentication_rejected"},${result},${sql.json(reason ? { reason } : {})})`;
}

export async function authenticateRemediationProvider(request: Request) {
  if (!remediationProviderConfigured()) {
    return { ok: false as const, status: 503, message: "Scoped remediation provider identity is not configured." };
  }
  const credential = providerCredential(request);
  if (!credential) return { ok: false as const, status: 401, message: "Scoped provider credential is required." };

  const sql = getPostgresSchedulerClient();
  const rows = await sql<ProviderIdentityRow[]>`
    select provider_id,credential_id,credential_sha256,tenant_id,organization_id,environment_id,capabilities,expires_at::text,rotated_at::text,grace_until::text,revoked_at::text
    from remediation_provider_identities
    where credential_id=${credential.credentialId}
      and revoked_at is null
      and expires_at is not null and expires_at > now()
      and (rotated_at is null or grace_until > now())
    limit 1
  `;
  const row = rows[0];
  if (row) {
    const lifecycle = evaluateProviderCredentialLifecycle({
      expiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      rotatedAt: row.rotated_at,
      graceUntil: row.grace_until,
    });
    if (!lifecycle.ok) {
      await recordProviderAuthEvent(row, "denied", lifecycle.reason);
      return {
        ok: false as const,
        status: 401,
        message: "Scoped provider credential is invalid, expired, revoked, or outside its rotation grace period.",
      };
    }
  }
  const actualHash = createHash("sha256").update(credential.raw).digest();
  const expectedHash =
    row && /^[a-f0-9]{64}$/.test(row.credential_sha256)
      ? Buffer.from(row.credential_sha256, "hex")
      : Buffer.alloc(actualHash.length);
  if (!row || expectedHash.length !== actualHash.length || !timingSafeEqual(expectedHash, actualHash)) {
    if (row) await recordProviderAuthEvent(row, "denied", "credential_digest_mismatch");
    return {
      ok: false as const,
      status: 401,
      message: "Scoped provider credential is invalid, expired, revoked, or outside its rotation grace period.",
    };
  }

  const capabilities = row.capabilities.filter(
    (value): value is RemediationProviderCapability => value === "patch" || value === "privilege",
  );
  if (!capabilities.length) {
    await recordProviderAuthEvent(row, "denied", "no_allowed_capabilities");
    return { ok: false as const, status: 403, message: "Provider identity has no allowed remediation capabilities." };
  }
  await sql`update remediation_provider_identities set last_authenticated_at=now() where credential_id=${row.credential_id}`;
  await recordProviderAuthEvent(row, "success");
  return {
    ok: true as const,
    identity: {
      providerId: row.provider_id,
      credentialId: row.credential_id,
      tenantId: row.tenant_id,
      organizationId: row.organization_id ?? undefined,
      environmentId: row.environment_id ?? undefined,
      capabilities,
    } satisfies RemediationProviderIdentity,
  };
}

export function providerIdentityAllowsScope(
  identity: RemediationProviderIdentity,
  scope: { tenantId: string; organizationId: string; environmentId: string },
  capability: RemediationProviderCapability,
) {
  return providerScopeAllows(identity, scope, capability);
}

export function remediationProviderPosture() {
  const available = remediationProviderConfigured();
  return {
    mode: available ? "scoped_database_identity" : "inventory_only",
    executionAvailable: available,
    detail: available
      ? "Provider endpoints require tenant/org/environment/capability-scoped workload credentials with database-authoritative expiry, rotation and revocation. Workload mTLS remains a separate qualification control."
      : "Inventory, planning, approval and verification are available. Execution fails closed until scoped provider identity is enabled.",
  };
}
