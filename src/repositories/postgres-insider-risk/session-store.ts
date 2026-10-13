import type { Sql } from "postgres";

import { readRecord } from "@/repositories/postgres-insider-risk/record";
import { withRlsScope, withSessionTokenRls } from "@/repositories/postgres-insider-risk/rls";
import type { AuthSessionRecord, SecurityAuditEvent } from "@/types/insider-risk";

export async function createAuditEvent(sql: Sql, event: SecurityAuditEvent) {
  return withRlsScope(sql, event, async (tx) => {
    await tx`
      insert into security_audit_events (
        id, tenant_id, organization_id, environment_id, event_type,
        actor_id, occurred_at, outcome, record
      ) values (
        ${event.id}, ${event.tenantId}, ${event.organizationId},
        ${event.environmentId}, ${event.type}, ${event.actorId ?? null},
        ${event.occurredAt}, ${event.outcome}, ${tx.json(event)}
      )
      on conflict (tenant_id, id) do nothing
    `;
    return event;
  });
}

export async function createSession(sql: Sql, session: AuthSessionRecord) {
  return withRlsScope(sql, session, async (tx) => {
    await tx`
      insert into auth_sessions (
        id, token_hash, tenant_id, organization_id, environment_id,
        user_id, expires_at, idle_expires_at, idle_timeout_seconds,
        last_seen_at, authz_version, principal_id, membership_id, target_authority_revision,
        authentication_method, authenticated_at, authentication_amr,
        authentication_acr, mfa_authenticated, auth_time_verified, step_up_purpose, revoked_at, record
      ) values (
        ${session.id}, ${session.tokenHash}, ${session.tenantId},
        ${session.organizationId}, ${session.environmentId}, ${session.user.id},
        ${session.expiresAt}, ${session.idleExpiresAt}, ${session.idleTimeoutSeconds},
        ${session.lastSeenAt}, ${session.authzVersion}, ${session.targetPrincipalId ?? null},
        ${session.targetMembershipId ?? null}, ${session.targetAuthorityRevision ?? null},
        ${session.authenticationMethod}, ${session.authenticatedAt},
        ${tx.json(session.authenticationAmr)}, ${session.authenticationAcr ?? null}, ${session.mfaAuthenticated},
        ${session.authTimeVerified}, ${session.stepUpPurpose ?? null}, ${session.revokedAt ?? null}, ${tx.json(session)}
      )
      on conflict (token_hash) do update
      set expires_at = excluded.expires_at,
          idle_expires_at = excluded.idle_expires_at,
          idle_timeout_seconds = excluded.idle_timeout_seconds,
          last_seen_at = excluded.last_seen_at,
          authz_version = excluded.authz_version,
          principal_id = excluded.principal_id,
          membership_id = excluded.membership_id,
          target_authority_revision = excluded.target_authority_revision,
          authentication_method = excluded.authentication_method,
          authenticated_at = excluded.authenticated_at,
          authentication_amr = excluded.authentication_amr,
          authentication_acr = excluded.authentication_acr,
          mfa_authenticated = excluded.mfa_authenticated,
          auth_time_verified = excluded.auth_time_verified,
          step_up_purpose = excluded.step_up_purpose,
          revoked_at = excluded.revoked_at,
          record = excluded.record
    `;
    return session;
  });
}

type SessionRow = {
  record: unknown;
  expires_at: string;
  idle_expires_at: string;
  idle_timeout_seconds: number;
  last_seen_at: string;
  authz_version: number;
  principal_id: string | null;
  membership_id: string | null;
  target_authority_revision: number | null;
  target_authority_stale_at: string | null;
  target_authority_stale_reason: string | null;
  authentication_method: "oidc" | "break_glass" | "local";
  authenticated_at: string;
  authentication_amr: unknown;
  authentication_acr: string | null;
  mfa_authenticated: boolean;
  auth_time_verified: boolean;
  step_up_purpose: import("@/types/auth").StepUpPurpose | null;
  revoked_at: string | null;
  revoked_by: string | null;
  revocation_reason: string | null;
};

export async function getSessionByTokenHash(sql: Sql, tokenHash: string) {
  return withSessionTokenRls(sql, tokenHash, async (tx) => {
    const rows = await tx<SessionRow[]>`
      select record, expires_at::text, idle_expires_at::text, idle_timeout_seconds,
             last_seen_at::text, authz_version, principal_id, membership_id, target_authority_revision,
             target_authority_stale_at::text,target_authority_stale_reason,
             authentication_method, authenticated_at::text, authentication_amr,
             authentication_acr, mfa_authenticated, auth_time_verified, step_up_purpose, revoked_at::text, revoked_by, revocation_reason
      from auth_sessions where token_hash = ${tokenHash} limit 1
    `;
    const row = rows[0];
    const record = readRecord<AuthSessionRecord>(row ? { record: row.record } : undefined);
    if (!record || !row) return null;
    return {
      ...record,
      expiresAt: new Date(row.expires_at).toISOString(),
      idleExpiresAt: new Date(row.idle_expires_at).toISOString(),
      idleTimeoutSeconds: Number(row.idle_timeout_seconds),
      lastSeenAt: new Date(row.last_seen_at).toISOString(),
      authzVersion: Number(row.authz_version),
      ...(row.principal_id ? { targetPrincipalId: row.principal_id } : {}),
      ...(row.membership_id ? { targetMembershipId: row.membership_id } : {}),
      ...(row.target_authority_revision ? { targetAuthorityRevision: Number(row.target_authority_revision) } : {}),
      ...(row.target_authority_stale_at
        ? { targetAuthorityStaleAt: new Date(row.target_authority_stale_at).toISOString() }
        : {}),
      ...(row.target_authority_stale_reason ? { targetAuthorityStaleReason: row.target_authority_stale_reason } : {}),
      authenticationMethod: row.authentication_method,
      authenticatedAt: new Date(row.authenticated_at).toISOString(),
      authenticationAmr: Array.isArray(row.authentication_amr) ? row.authentication_amr.map(String) : [],
      ...(row.authentication_acr ? { authenticationAcr: row.authentication_acr } : {}),
      mfaAuthenticated: Boolean(row.mfa_authenticated),
      authTimeVerified: Boolean(row.auth_time_verified),
      ...(row.step_up_purpose ? { stepUpPurpose: row.step_up_purpose } : {}),
      ...(row.revoked_at ? { revokedAt: new Date(row.revoked_at).toISOString() } : {}),
      ...(row.revoked_by ? { revokedBy: row.revoked_by } : {}),
      ...(row.revocation_reason ? { revocationReason: row.revocation_reason } : {}),
    } satisfies AuthSessionRecord;
  });
}

export async function touchSession(
  sql: Sql,
  tokenHash: string,
  input: { lastSeenAt: string; idleExpiresAt: string; user: AuthSessionRecord["user"]; authzVersion: number },
) {
  return withSessionTokenRls(sql, tokenHash, async (tx) => {
    const rows = await tx<{ record: unknown }[]>`
      select record from auth_sessions where token_hash=${tokenHash} and revoked_at is null limit 1
    `;
    const existing = readRecord<AuthSessionRecord>(rows[0]);
    if (!existing) return;
    const next: AuthSessionRecord = { ...existing, ...input };
    await tx`select set_config('app.tenant_id', ${existing.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${existing.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${existing.environmentId}, true)`;
    await tx`
      update auth_sessions
      set last_seen_at=${input.lastSeenAt}, idle_expires_at=${input.idleExpiresAt},
          authz_version=${input.authzVersion}, record=${tx.json(next)}
      where token_hash=${tokenHash} and revoked_at is null
    `;
  });
}

export async function revokeSession(
  sql: Sql,
  tokenHash: string,
  revokedAt: string,
  revokedBy = "system:session",
  revocationReason = "session_revoked",
) {
  return withSessionTokenRls(sql, tokenHash, async (tx) => {
    const rows = await tx<{ record: unknown }[]>`
      select record from auth_sessions where token_hash = ${tokenHash} limit 1
    `;
    const existing = readRecord<AuthSessionRecord>(rows[0]);
    if (!existing) return;

    const next = { ...existing, revokedAt, revokedBy, revocationReason };
    await tx`select set_config('app.tenant_id', ${existing.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${existing.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${existing.environmentId}, true)`;
    await tx`
      update auth_sessions
      set revoked_at = ${revokedAt}, revoked_by=${revokedBy}, revocation_reason=${revocationReason}, record = ${tx.json(next)}
      where token_hash = ${tokenHash}
    `;
  });
}
