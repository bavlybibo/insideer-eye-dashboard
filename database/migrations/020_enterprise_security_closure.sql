-- INSIDEER EYE 0.63.0 — Enterprise Security Closure.
-- Defense-in-depth for tenant isolation, service accounts, retention/legal hold,
-- restore dual control, encrypted backup evidence and tamper-evident audit exports.

create table if not exists platform_table_classification (
  table_name text primary key,
  scope_class text not null check (scope_class in ('global','tenant','organization','environment')),
  data_class text not null,
  isolation_strategy text not null,
  contains_customer_data boolean not null default false,
  rationale text not null,
  updated_at timestamptz not null default now()
);


create table if not exists hunting_schedule_index (
  schedule_id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  state text not null check (state in ('enabled','paused')),
  next_run_at timestamptz not null,
  lease_id text,
  lease_until timestamptz,
  updated_at timestamptz not null
);
create index if not exists hunting_schedule_index_due_idx
  on hunting_schedule_index (state, next_run_at, lease_until);

insert into hunting_schedule_index(schedule_id,tenant_id,organization_id,environment_id,state,next_run_at,updated_at)
select id,tenant_id,organization_id,environment_id,state,next_run_at,updated_at
from hunting_schedules
on conflict(schedule_id) do update set
  tenant_id=excluded.tenant_id,organization_id=excluded.organization_id,environment_id=excluded.environment_id,
  state=excluded.state,next_run_at=excluded.next_run_at,updated_at=excluded.updated_at;

create table if not exists api_service_accounts (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  name text not null,
  description text not null default '',
  state text not null check (state in ('active','disabled')),
  permissions jsonb not null default '[]'::jsonb,
  owner_id text not null,
  last_used_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (tenant_id, organization_id, environment_id, name)
);

create table if not exists api_service_account_credentials (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  service_account_id text not null references api_service_accounts(id) on delete cascade,
  key_id text not null unique,
  secret_hash text not null,
  secret_prefix text not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  rotated_from_id text,
  created_by text not null
);
create index if not exists api_service_account_credentials_account_idx
  on api_service_account_credentials (tenant_id, organization_id, environment_id, service_account_id, issued_at desc);

create table if not exists data_retention_policies (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  data_class text not null check (data_class in ('telemetry','agent_health','integration_events','hunting_runs','detection_runs','support_messages','security_audit')),
  retention_days integer not null check (retention_days between 1 and 3650),
  action text not null check (action in ('retain','delete')),
  state text not null check (state in ('enabled','disabled')),
  owner_id text not null,
  reason text not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (tenant_id, organization_id, environment_id, data_class)
);

create table if not exists legal_holds (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  name text not null,
  data_class text not null check (data_class in ('all','telemetry','agent_health','integration_events','hunting_runs','detection_runs','support_messages','security_audit')),
  reason text not null,
  external_reference text,
  state text not null check (state in ('active','released')),
  created_by text not null,
  created_at timestamptz not null,
  expires_at timestamptz,
  released_by text,
  released_at timestamptz,
  release_reason text
);
create index if not exists legal_holds_scope_state_idx
  on legal_holds (tenant_id, organization_id, environment_id, state, data_class, created_at desc);

create table if not exists platform_restore_authorizations (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  backup_sha256 text not null,
  target_database text not null,
  state text not null check (state in ('requested','approved','rejected','used','expired')),
  requested_by text not null,
  request_reason text not null,
  requested_at timestamptz not null,
  approved_by text,
  approval_reason text,
  approved_at timestamptz,
  expires_at timestamptz not null,
  used_at timestamptz,
  record jsonb not null default '{}'::jsonb
);
create index if not exists platform_restore_authorizations_scope_idx
  on platform_restore_authorizations (tenant_id, organization_id, environment_id, state, expires_at desc);

create table if not exists audit_export_receipts (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  from_at timestamptz,
  to_at timestamptz,
  event_count integer not null check (event_count >= 0),
  chain_root_sha256 text not null,
  manifest_sha256 text not null,
  export_format text not null check (export_format in ('hash_chain_json_v1')),
  target_uri text,
  immutable_storage_attested boolean not null default false,
  storage_attestation text,
  generated_by text not null,
  generated_at timestamptz not null,
  record jsonb not null default '{}'::jsonb
);
create index if not exists audit_export_receipts_scope_idx
  on audit_export_receipts (tenant_id, organization_id, environment_id, generated_at desc);

alter table auth_sessions add column if not exists revoked_by text;
alter table auth_sessions add column if not exists revocation_reason text;

alter table platform_backup_receipts add column if not exists encrypted boolean not null default false;
alter table platform_backup_receipts add column if not exists encryption_algorithm text;
alter table platform_backup_receipts add column if not exists encryption_key_id text;
alter table platform_backup_receipts add column if not exists ciphertext_sha256 text;
alter table platform_backup_receipts add column if not exists immutable_target_uri text;
alter table platform_backup_receipts add column if not exists immutable_attested_at timestamptz;
alter table platform_backup_receipts add column if not exists retention_until timestamptz;

alter table platform_restore_receipts add column if not exists authorization_id text;

-- Refresh classification from the actual schema. All customer-content tables carrying tenant/org/environment
-- columns are environment-scoped. Internal routing indexes remain environment-scoped too and are FORCE-RLS;
-- the dedicated insideer_scheduler database role is the only intentional cross-scope reader.
insert into platform_table_classification (table_name, scope_class, data_class, isolation_strategy, contains_customer_data, rationale, updated_at)
select c.table_name,
       case
         when e.column_name is not null and o.column_name is not null and t.column_name is not null then 'environment'
         when o.column_name is not null and t.column_name is not null then 'organization'
         when t.column_name is not null then 'tenant'
         else 'global'
       end,
       case
         when c.table_name in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index') then 'internal_routing'
         when c.table_name in ('login_rate_limits','registration_requests') then 'pre_auth_platform'
         when c.table_name in ('exposure_provider_cache','exposure_cpe_cache') then 'public_provider_cache'
         when c.table_name in ('platform_backup_receipts','platform_restore_receipts','platform_table_classification') then 'platform_metadata'
         else 'customer_operational'
       end,
       case
         when t.column_name is not null then
           case when c.table_name in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index')
             then 'force_rls_plus_dedicated_scheduler_role' else 'force_rls' end
         else 'restricted_global_system_table'
       end,
       (t.column_name is not null
        and c.table_name not in ('detection_rule_schedule_index','remediation_provider_queue_index','integration_schedule_index','hunting_schedule_index')),
       case
         when e.column_name is not null and o.column_name is not null and t.column_name is not null then
           'Rows are bound to tenant, organization and environment. Runtime access must fail closed through RLS.'
         when o.column_name is not null and t.column_name is not null then
           'Rows are bound to tenant and organization. Runtime access must fail closed through RLS.'
         when t.column_name is not null then
           'Rows are tenant-scoped. Runtime access must fail closed through RLS.'
         else 'No tenant/org/environment row scope exists; access is controlled as deployment-global system metadata.'
       end,
       now()
from information_schema.tables c
left join information_schema.columns t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.column_name='tenant_id'
left join information_schema.columns o on o.table_schema=c.table_schema and o.table_name=c.table_name and o.column_name='organization_id'
left join information_schema.columns e on e.table_schema=c.table_schema and e.table_name=c.table_name and e.column_name='environment_id'
where c.table_schema=current_schema() and c.table_type='BASE TABLE'
on conflict (table_name) do update set
  scope_class=excluded.scope_class,
  data_class=excluded.data_class,
  isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,
  rationale=excluded.rationale,
  updated_at=excluded.updated_at;

-- Apply standard FORCE-RLS to every scoped table. Environment scope uses the canonical helper;
-- tenant/org policies deliberately do not depend on an environment identifier they do not possess.
DO $$
DECLARE r record;
DECLARE predicate text;
BEGIN
  FOR r IN
    select table_name, scope_class from platform_table_classification where scope_class in ('tenant','organization','environment')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', r.table_name);
    predicate := case r.scope_class
      when 'tenant' then 'tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')'
      when 'organization' then 'tenant_id = nullif(current_setting(''app.tenant_id'', true), '''') AND organization_id = nullif(current_setting(''app.organization_id'', true), '''')'
      else 'insideer_scope_matches(tenant_id, organization_id, environment_id)'
    end;
    IF NOT EXISTS (
      select 1 from pg_policies where schemaname=current_schema() and tablename=r.table_name and policyname='insideer_scope_policy'
    ) THEN
      EXECUTE format('CREATE POLICY insideer_scope_policy ON %I USING (%s) WITH CHECK (%s)',r.table_name,predicate,predicate);
    END IF;
  END LOOP;
END $$;

-- Exact pre-auth bootstrap paths remain bounded. These do not grant broad tenant visibility;
-- the application sets only an opaque enrollment/key/credential/agent identifier for one transaction.
DROP POLICY IF EXISTS insideer_agent_enrollment_lookup_policy ON agent_enrollments;
CREATE POLICY insideer_agent_enrollment_lookup_policy ON agent_enrollments FOR SELECT
USING (id = nullif(current_setting('app.agent_enrollment_id', true), ''));

DROP POLICY IF EXISTS insideer_agent_key_lookup_policy ON agent_credentials;
CREATE POLICY insideer_agent_key_lookup_policy ON agent_credentials FOR SELECT
USING (
  key_id = nullif(current_setting('app.agent_key_id', true), '')
  OR id = nullif(current_setting('app.agent_credential_id', true), '')
  OR agent_id = nullif(current_setting('app.agent_id', true), '')
);
DROP POLICY IF EXISTS insideer_agent_credential_update_policy ON agent_credentials;
CREATE POLICY insideer_agent_credential_update_policy ON agent_credentials FOR UPDATE
USING (
  id = nullif(current_setting('app.agent_credential_id', true), '')
  OR agent_id = nullif(current_setting('app.agent_id', true), '')
)
WITH CHECK (
  id = nullif(current_setting('app.agent_credential_id', true), '')
  OR agent_id = nullif(current_setting('app.agent_id', true), '')
);

DROP POLICY IF EXISTS insideer_agent_identity_select_policy ON managed_agents;
CREATE POLICY insideer_agent_identity_select_policy ON managed_agents FOR SELECT
USING (id = nullif(current_setting('app.agent_id', true), ''));
DROP POLICY IF EXISTS insideer_agent_identity_update_policy ON managed_agents;
CREATE POLICY insideer_agent_identity_update_policy ON managed_agents FOR UPDATE
USING (id = nullif(current_setting('app.agent_id', true), ''))
WITH CHECK (id = nullif(current_setting('app.agent_id', true), ''));

-- Agent-originated command delivery/receipts can see only rows for the authenticated Agent identity.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agent_commands','agent_command_events','agent_heartbeats','agent_software_inventory','agent_exposure_assessments'] LOOP
    IF EXISTS (select 1 from information_schema.columns where table_schema=current_schema() and table_name=t and column_name='agent_id') THEN
      IF NOT EXISTS (select 1 from pg_policies where schemaname=current_schema() and tablename=t and policyname='insideer_agent_identity_policy') THEN
        EXECUTE format(
          'CREATE POLICY insideer_agent_identity_policy ON %I USING (agent_id = nullif(current_setting(''app.agent_id'', true), '''')) WITH CHECK (agent_id = nullif(current_setting(''app.agent_id'', true), ''''))',
          t
        );
      END IF;
    END IF;
  END LOOP;
END $$;

-- Service-account credential lookup is exact-key only before its scope is known.
DROP POLICY IF EXISTS insideer_service_account_key_lookup ON api_service_account_credentials;
CREATE POLICY insideer_service_account_key_lookup ON api_service_account_credentials FOR SELECT
USING (key_id = nullif(current_setting('app.service_account_key_id', true), ''));

-- Operational audit/history tables are append-only for the application runtime role. The database
-- owner remains responsible for controlled maintenance/retention operations outside the app role.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (select 1 from pg_roles where rolname='insideer_runtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'security_audit_events','agent_command_events','remote_support_audit_entries',
      'incident_case_decisions','incident_case_activity','remediation_activity',
      'exposure_remediation_activity','integration_activity','audit_export_receipts'
    ] LOOP
      IF to_regclass(t) IS NOT NULL THEN
        EXECUTE format('REVOKE UPDATE, DELETE ON TABLE %I FROM insideer_runtime', t);
      END IF;
    END LOOP;
  END IF;
END $$;

comment on table platform_table_classification is '0.63 authoritative database tenancy/isolation classification for every table in the deployment.';
comment on table api_service_accounts is 'Bounded non-human API principals. Credentials are hashed, expiring and separately rotatable.';
comment on table data_retention_policies is 'Governed per-scope retention policy. Automatic destructive enforcement remains opt-in and legal-hold aware.';
comment on table legal_holds is 'Legal/compliance hold that blocks retention deletion for a data class while active.';
comment on table platform_restore_authorizations is 'Time-bounded dual-control authorization required before a production database restore.';
comment on table audit_export_receipts is 'Tamper-evident audit export hash-chain receipt. Immutability is only claimed when external immutable storage is attested.';
