-- INSIDEER EYE 0.63.3 R2 — Multi-tenant authentication bootstrap + registration RLS.
-- Hostname routing resolves only allowlisted tenant contexts. Public registration writes are
-- scoped through app.tenant_id/app.organization_id/app.environment_id, and OIDC callback
-- bootstrap may read exactly one transaction by an unguessable state hash before scope is known.

alter table registration_requests add column if not exists tenant_id text;
alter table registration_requests add column if not exists organization_id text;
alter table registration_requests add column if not exists environment_id text;

-- R2 upgrades legacy single-tenant onboarding rows into the historical deployment scope.
-- New deployments should configure AUTH_TENANT_REGISTRY_JSON before accepting onboarding traffic.
update registration_requests
set tenant_id=coalesce(tenant_id,'tenant_insideer_demo'),
    organization_id=coalesce(organization_id,'org_finco_demo'),
    environment_id=coalesce(environment_id,'env_production')
where tenant_id is null or organization_id is null or environment_id is null;

alter table registration_requests alter column tenant_id set not null;
alter table registration_requests alter column organization_id set not null;
alter table registration_requests alter column environment_id set not null;

drop index if exists registration_requests_email_idx;
create unique index if not exists registration_requests_scope_email_uq
  on registration_requests (tenant_id, organization_id, environment_id, lower(email));
create index if not exists registration_requests_scope_status_updated_idx
  on registration_requests (tenant_id, organization_id, environment_id, status, updated_at desc);

alter table registration_requests enable row level security;
alter table registration_requests force row level security;
drop policy if exists insideer_scope_policy on registration_requests;
create policy insideer_scope_policy on registration_requests
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

-- The callback does not yet know tenant scope. Permit SELECT of only the row whose high-entropy
-- state hash was supplied in app.oidc_state_hash. Consumption/update still requires normal scope.
alter table oidc_auth_transactions enable row level security;
alter table oidc_auth_transactions force row level security;
drop policy if exists insideer_oidc_state_lookup_policy on oidc_auth_transactions;
create policy insideer_oidc_state_lookup_policy on oidc_auth_transactions for select
  using (
    state_hash = nullif(current_setting('app.oidc_state_hash', true), '')
    or insideer_scope_matches(tenant_id, organization_id, environment_id)
  );

insert into platform_table_classification (
  table_name, scope_class, data_class, isolation_strategy,
  contains_customer_data, rationale, updated_at
) values (
  'registration_requests','environment','identity_onboarding','force_rls',true,
  'Public onboarding requests are resolved from an allowlisted hostname to tenant/org/environment and are visible only inside that RLS scope.',now()
)
on conflict (table_name) do update set
  scope_class=excluded.scope_class,
  data_class=excluded.data_class,
  isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,
  rationale=excluded.rationale,
  updated_at=excluded.updated_at;

comment on table registration_requests is
  'Tenant-scoped governed onboarding queue. Public submissions are hostname-resolved and FORCE-RLS; no credentials are provisioned by this table.';
comment on policy insideer_oidc_state_lookup_policy on oidc_auth_transactions is
  'Allows exact pre-auth OIDC state lookup only; all transaction mutation remains tenant/org/environment scoped.';
