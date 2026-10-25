-- INSIDEER EYE 0.63.3 R6 — Granular Remote RBAC + step-up authentication
-- Sessions persist only authentication-assurance metadata needed for authorization decisions.
-- No tokens, MFA secrets, recovery codes, or provider credentials are stored.

alter table auth_sessions add column if not exists authentication_method text;
alter table auth_sessions add column if not exists authenticated_at timestamptz;
alter table auth_sessions add column if not exists authentication_amr jsonb not null default '[]'::jsonb;
alter table auth_sessions add column if not exists authentication_acr text;
alter table auth_sessions add column if not exists mfa_authenticated boolean not null default false;
alter table auth_sessions add column if not exists auth_time_verified boolean not null default false;
alter table auth_sessions add column if not exists step_up_purpose text;

update auth_sessions
set authentication_method = coalesce(authentication_method, 'local'),
    authenticated_at = coalesce(authenticated_at, created_at),
    authentication_amr = coalesce(authentication_amr, '[]'::jsonb),
    mfa_authenticated = coalesce(mfa_authenticated, false),
    auth_time_verified = coalesce(auth_time_verified, false)
where authentication_method is null or authenticated_at is null;

alter table auth_sessions
  alter column authentication_method set not null,
  alter column authenticated_at set not null;

alter table auth_sessions drop constraint if exists auth_sessions_authentication_method_check;
alter table auth_sessions add constraint auth_sessions_authentication_method_check
  check (authentication_method in ('oidc','break_glass','local'));

alter table auth_sessions drop constraint if exists auth_sessions_step_up_purpose_check;
alter table auth_sessions add constraint auth_sessions_step_up_purpose_check
  check (step_up_purpose is null or step_up_purpose in ('remote_control','remote_elevation','remote_it_action'));

alter table oidc_auth_transactions add column if not exists step_up_purpose text;
alter table oidc_auth_transactions add column if not exists step_up_user_id text;
alter table oidc_auth_transactions drop constraint if exists oidc_auth_transactions_step_up_purpose_check;
alter table oidc_auth_transactions add constraint oidc_auth_transactions_step_up_purpose_check
  check (step_up_purpose is null or step_up_purpose in ('remote_control','remote_elevation','remote_it_action'));

-- Sessions created before R6 do not carry provider-verifiable assurance metadata. They remain usable
-- for normal browsing but can never satisfy a step-up check because mfa_authenticated defaults false.
create index if not exists auth_sessions_assurance_idx
  on auth_sessions (tenant_id, user_id, authentication_method, mfa_authenticated, authenticated_at desc)
  where revoked_at is null;

comment on column auth_sessions.authentication_amr is 'Normalized OIDC AMR labels only; never stores MFA secrets, codes, tokens, or credentials.';
comment on column auth_sessions.auth_time_verified is 'True only when the OIDC provider supplied a validated auth_time claim; ID-token iat is not treated as user-authentication freshness.';
comment on column auth_sessions.mfa_authenticated is 'True only when configured OIDC AMR/ACR evidence satisfies the tenant MFA policy.';
comment on column oidc_auth_transactions.step_up_user_id is 'Current IAM principal bound to an explicit step-up transaction; callback identity switching is rejected.';
comment on column auth_sessions.step_up_purpose is 'Sensitive operation purpose that caused the latest OIDC session rotation, when applicable.';
