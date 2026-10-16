-- INSIDEER EYE 0.63.3 R1 — Session Freshness & IAM Revocation Closure
-- Authorization-sensitive identity changes invalidate existing sessions. Sessions gain
-- explicit idle expiry and a canonical IAM authorization revision.

alter table iam_users add column if not exists authz_version bigint not null default 1;

alter table auth_sessions add column if not exists authz_version bigint not null default 1;
alter table auth_sessions add column if not exists last_seen_at timestamptz;
alter table auth_sessions add column if not exists idle_expires_at timestamptz;
alter table auth_sessions add column if not exists idle_timeout_seconds integer;

update auth_sessions
set last_seen_at = coalesce(last_seen_at, nullif(record->>'lastSeenAt','')::timestamptz, created_at),
    idle_expires_at = coalesce(idle_expires_at, now()),
    idle_timeout_seconds = coalesce(idle_timeout_seconds, 60)
where last_seen_at is null or idle_expires_at is null or idle_timeout_seconds is null;

-- Existing sessions predate authorization-revision and idle-expiry proof. Fail closed and
-- require a fresh sign-in after this migration rather than inheriting unverifiable state.
update auth_sessions
set revoked_at = coalesce(revoked_at, now()),
    revoked_by = coalesce(revoked_by, 'system:r1_migration'),
    revocation_reason = coalesce(revocation_reason, 'session_freshness_migration'),
    record = jsonb_set(
      jsonb_set(
        jsonb_set(record, '{revokedAt}', to_jsonb(coalesce(revoked_at, now())::text), true),
        '{revokedBy}', to_jsonb(coalesce(revoked_by, 'system:r1_migration')::text), true
      ),
      '{revocationReason}', to_jsonb(coalesce(revocation_reason, 'session_freshness_migration')::text), true
    )
where revoked_at is null;

alter table auth_sessions
  alter column last_seen_at set not null,
  alter column idle_expires_at set not null,
  alter column idle_timeout_seconds set not null;

alter table auth_sessions drop constraint if exists auth_sessions_idle_timeout_seconds_check;
alter table auth_sessions add constraint auth_sessions_idle_timeout_seconds_check
  check (idle_timeout_seconds between 60 and 1209600);

create index if not exists auth_sessions_active_user_idx
  on auth_sessions (tenant_id, user_id, authz_version, idle_expires_at, expires_at)
  where revoked_at is null;
create index if not exists auth_sessions_idle_expiry_idx
  on auth_sessions (idle_expires_at)
  where revoked_at is null;

comment on column iam_users.authz_version is 'Monotonic authorization revision. Changes only when active/role authorization state changes.';
comment on column auth_sessions.authz_version is 'IAM authorization revision captured at authentication; mismatch fails closed and requires re-authentication.';
comment on column auth_sessions.idle_expires_at is 'Sliding idle-expiry deadline touched at a throttled interval and capped by absolute expires_at.';
