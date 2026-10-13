-- INSIDEER EYE 0.55.0 — Enterprise IAM & Platform
-- Additive IAM directory, OIDC transaction state, SCIM resources, and RLS defense-in-depth.

create table if not exists iam_users (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  external_id text,
  user_name text not null,
  email text not null,
  display_name text not null,
  active boolean not null default true,
  role text not null check (role in ('super_admin','it_admin','soc_analyst','it_operator','employee')),
  department text not null default 'Unassigned',
  source text not null check (source in ('oidc','scim','local_break_glass','admin')),
  oidc_issuer text,
  oidc_subject text,
  locale text,
  time_zone text,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index if not exists iam_users_scope_username_uq on iam_users (tenant_id, lower(user_name));
create unique index if not exists iam_users_scope_email_uq on iam_users (tenant_id, lower(email));
create unique index if not exists iam_users_oidc_subject_uq on iam_users (oidc_issuer, oidc_subject) where oidc_issuer is not null and oidc_subject is not null;
create index if not exists iam_users_scope_active_idx on iam_users (tenant_id, organization_id, environment_id, active, updated_at desc);

create table if not exists iam_groups (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  external_id text,
  display_name text not null,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists iam_groups_scope_name_uq on iam_groups (tenant_id, lower(display_name));
create unique index if not exists iam_groups_scope_external_uq on iam_groups (tenant_id, external_id) where external_id is not null;

create table if not exists iam_group_memberships (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  group_id text not null references iam_groups(id) on delete cascade,
  user_id text not null references iam_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tenant_id, group_id, user_id)
);
create index if not exists iam_group_memberships_user_idx on iam_group_memberships (tenant_id, user_id, group_id);

create table if not exists oidc_auth_transactions (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  state_hash text unique not null,
  nonce_hash text not null,
  code_verifier_ciphertext text not null,
  remember_me boolean not null default false,
  return_to text not null default '/',
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists oidc_auth_transactions_expiry_idx on oidc_auth_transactions (expires_at) where consumed_at is null;

create table if not exists platform_backup_receipts (
  id text primary key,
  backup_file text not null,
  sha256 text not null,
  postgres_version text,
  database_name text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  record jsonb not null default '{}'::jsonb
);

create table if not exists platform_restore_receipts (
  id text primary key,
  backup_sha256 text not null,
  target_database text not null,
  mode text not null check (mode in ('test','promote')),
  outcome text not null check (outcome in ('passed','failed','rolled_back')),
  created_at timestamptz not null default now(),
  record jsonb not null default '{}'::jsonb
);

create or replace function insideer_scope_matches(row_tenant text, row_organization text, row_environment text)
returns boolean
language sql
stable
as $$
  select row_tenant = nullif(current_setting('app.tenant_id', true), '')
     and row_organization = nullif(current_setting('app.organization_id', true), '')
     and row_environment = nullif(current_setting('app.environment_id', true), '')
$$;

-- New IAM resources are FORCE-RLS from day one.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['iam_users','iam_groups','iam_group_memberships','oidc_auth_transactions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (select 1 from pg_policies where schemaname=current_schema() and tablename=t and policyname='insideer_scope_policy') THEN
      EXECUTE format('CREATE POLICY insideer_scope_policy ON %I USING (insideer_scope_matches(tenant_id, organization_id, environment_id)) WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id))', t);
    END IF;
  END LOOP;
END $$;

-- Session lookup is token-bound before tenant context is known, then remains tenant-scoped for writes.
ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS insideer_session_policy ON auth_sessions;
CREATE POLICY insideer_session_policy ON auth_sessions
USING (
  token_hash = nullif(current_setting('app.session_token_hash', true), '')
  OR insideer_scope_matches(tenant_id, organization_id, environment_id)
)
WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id));

ALTER TABLE security_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS insideer_audit_scope_policy ON security_audit_events;
CREATE POLICY insideer_audit_scope_policy ON security_audit_events
USING (insideer_scope_matches(tenant_id, organization_id, environment_id))
WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id));

comment on function insideer_scope_matches(text,text,text) is 'Fail-closed tenant/org/environment predicate for INSIDEER EYE RLS policies.';
comment on table iam_users is 'Canonical enterprise identity directory synchronized by OIDC, SCIM, explicit break-glass, or administration.';
comment on table oidc_auth_transactions is 'Short-lived OIDC Authorization Code + PKCE transaction state; verifier ciphertext is protected with AUTH_SECRET.';
