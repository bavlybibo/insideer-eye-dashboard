-- INSIDEER EYE 0.60.0 — Endpoint Remediation & Patch Management.
-- Additive, scope-bound control-plane data. It never treats deployment intent as proof of remediation.

create table if not exists remediation_patch_catalog (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  source text not null check (source in ('windows_quality','windows_feature','third_party')),
  provider text not null,
  provider_patch_id text not null,
  product_id text not null,
  product_name text not null,
  target_version text not null,
  severity text not null check (severity in ('critical','high','medium','low','unknown')),
  state text not null check (state in ('available','superseded','withdrawn')),
  release_at timestamptz not null,
  known_exploited boolean not null default false,
  imported_by text not null,
  imported_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  unique (tenant_id, organization_id, environment_id, provider, provider_patch_id)
);
create index if not exists remediation_patch_catalog_scope_idx
  on remediation_patch_catalog (tenant_id, organization_id, environment_id, state, release_at desc);
create index if not exists remediation_patch_catalog_product_idx
  on remediation_patch_catalog (tenant_id, organization_id, environment_id, product_id, target_version);

create table if not exists remediation_campaigns (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  patch_id text not null references remediation_patch_catalog(id),
  name text not null,
  state text not null check (state in ('draft','assessing','awaiting_approval','approved','deploying','paused','verifying','completed','failed','rolled_back','cancelled')),
  owner_id text not null,
  approval_required boolean not null default true,
  approved_by text,
  approved_at timestamptz,
  execution_provider text not null,
  provider_state text not null check (provider_state in ('not_configured','ready','degraded')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  started_at timestamptz,
  completed_at timestamptz,
  record jsonb not null
);
create index if not exists remediation_campaigns_scope_idx
  on remediation_campaigns (tenant_id, organization_id, environment_id, state, updated_at desc);

create table if not exists remediation_campaign_targets (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  campaign_id text not null references remediation_campaigns(id) on delete cascade,
  agent_id text not null,
  device_id text not null,
  hostname text not null,
  ring text not null check (ring in ('canary','pilot','broad','production')),
  state text not null check (state in ('eligible','excluded','queued','installing','reboot_pending','verifying','succeeded','failed','rolled_back','exception')),
  current_version text,
  target_version text not null,
  risk_score integer not null default 0 check (risk_score between 0 and 100),
  criticality text not null check (criticality in ('tier0','tier1','tier2','tier3','unclassified')),
  applicability text not null check (applicability in ('affected','not_affected','unknown')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  last_error text,
  reboot_required boolean not null default false,
  verified_at timestamptz,
  record jsonb not null,
  primary key (tenant_id, campaign_id, agent_id),
  foreign key (tenant_id, agent_id) references managed_agents(tenant_id, id) on delete cascade
);
create index if not exists remediation_targets_scope_idx
  on remediation_campaign_targets (tenant_id, organization_id, environment_id, campaign_id, ring, state);
create index if not exists remediation_targets_agent_idx
  on remediation_campaign_targets (tenant_id, agent_id, state);

create table if not exists remediation_campaign_waves (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  campaign_id text not null references remediation_campaigns(id) on delete cascade,
  ring text not null check (ring in ('canary','pilot','broad','production')),
  wave_order integer not null check (wave_order between 1 and 4),
  state text not null check (state in ('planned','ready','running','paused','verifying','completed','failed','rolled_back')),
  started_at timestamptz,
  completed_at timestamptz,
  record jsonb not null,
  unique (tenant_id, campaign_id, ring)
);
create index if not exists remediation_waves_scope_idx
  on remediation_campaign_waves (tenant_id, organization_id, environment_id, campaign_id, wave_order);

create table if not exists remediation_attempts (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  campaign_id text not null references remediation_campaigns(id) on delete cascade,
  agent_id text not null,
  wave_id text references remediation_campaign_waves(id) on delete set null,
  attempt_number integer not null check (attempt_number > 0),
  state text not null check (state in ('queued','submitted','installing','reboot_pending','verifying','succeeded','failed','rolled_back')),
  provider text not null,
  provider_reference text,
  requested_by text not null,
  requested_at timestamptz not null,
  finished_at timestamptz,
  error_code text,
  error_detail text,
  record jsonb not null,
  unique (tenant_id, campaign_id, agent_id, attempt_number)
);
create index if not exists remediation_attempts_scope_idx
  on remediation_attempts (tenant_id, organization_id, environment_id, campaign_id, requested_at desc);

create table if not exists remediation_exceptions (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  campaign_id text not null references remediation_campaigns(id) on delete cascade,
  agent_id text not null,
  exception_type text not null check (exception_type in ('defer','exclude','risk_acceptance','incompatible')),
  reason text not null,
  compensating_control text,
  created_by text not null,
  created_at timestamptz not null,
  expires_at timestamptz,
  record jsonb not null
);
create index if not exists remediation_exceptions_scope_idx
  on remediation_exceptions (tenant_id, organization_id, environment_id, campaign_id, expires_at);

create table if not exists endpoint_privilege_policies (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  name text not null,
  state text not null check (state in ('draft','enabled','disabled','deprecated')),
  approval_mode text not null check (approval_mode in ('support_approved','policy_approved')),
  target_kind text not null check (target_kind in ('file_hash','publisher','package')),
  target_value text not null,
  maximum_duration_minutes integer not null check (maximum_duration_minutes between 1 and 60),
  owner_id text not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null
);
create index if not exists endpoint_privilege_policies_scope_idx
  on endpoint_privilege_policies (tenant_id, organization_id, environment_id, state, updated_at desc);

create table if not exists endpoint_privilege_requests (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  policy_id text not null references endpoint_privilege_policies(id),
  agent_id text not null,
  device_id text not null,
  requested_by text not null,
  reason text not null,
  requested_at timestamptz not null,
  expires_at timestamptz not null,
  state text not null check (state in ('requested','approved','denied','expired','active','completed','failed')),
  approved_by text,
  approved_at timestamptz,
  provider_state text not null check (provider_state in ('policy_only','provider_pending','enforced','failed')),
  provider_reference text,
  record jsonb not null,
  foreign key (tenant_id, agent_id) references managed_agents(tenant_id, id) on delete cascade
);
create index if not exists endpoint_privilege_requests_scope_idx
  on endpoint_privilege_requests (tenant_id, organization_id, environment_id, state, requested_at desc);

create table if not exists remediation_provider_queue_index (
  id text primary key,
  work_kind text not null check (work_kind in ('patch','privilege')),
  resource_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  state text not null check (state in ('queued','claimed','done')),
  available_at timestamptz not null,
  lease_expires_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (work_kind, resource_id)
);
create index if not exists remediation_provider_queue_due_idx
  on remediation_provider_queue_index (state, available_at, lease_expires_at);

create table if not exists remediation_activity (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  resource_type text not null check (resource_type in ('patch','campaign','target','wave','exception','privilege_policy','privilege_request')),
  resource_id text not null,
  event_type text not null,
  actor_id text not null,
  what text not null,
  why text not null,
  evidence jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null
);
create index if not exists remediation_activity_scope_idx
  on remediation_activity (tenant_id, organization_id, environment_id, occurred_at desc);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'remediation_patch_catalog','remediation_campaigns','remediation_campaign_targets',
    'remediation_campaign_waves','remediation_attempts','remediation_exceptions',
    'endpoint_privilege_policies','endpoint_privilege_requests','remediation_activity'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (
      select 1 from pg_policies where schemaname=current_schema() and tablename=t and policyname='insideer_scope_policy'
    ) THEN
      EXECUTE format(
        'CREATE POLICY insideer_scope_policy ON %I USING (insideer_scope_matches(tenant_id, organization_id, environment_id)) WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id))',
        t
      );
    END IF;
  END LOOP;
END $$;

comment on table remediation_provider_queue_index is 'Minimal cross-scope provider work index. It contains no patch payload, command, user reason or executable target; protected payload is loaded only after entering the exact RLS scope.';
comment on table remediation_patch_catalog is 'Trusted provider patch metadata. Catalog availability never implies endpoint applicability or installation.';
comment on table remediation_campaigns is 'Governed staged remediation campaign. Deployment intent is distinct from provider execution and inventory verification.';
comment on table remediation_campaign_targets is 'Per-endpoint immutable-at-plan risk/criticality and staged rollout assignment with verification truth.';
comment on table endpoint_privilege_policies is 'Least-privilege JIT elevation policy scoped to a hash, publisher or package; wildcard arbitrary elevation is intentionally not modeled.';
comment on table endpoint_privilege_requests is 'Audited bounded elevation request. Policy approval does not claim endpoint enforcement unless provider_state=enforced.';
