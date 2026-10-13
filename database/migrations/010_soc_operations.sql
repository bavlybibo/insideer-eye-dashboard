-- INSIDEER EYE 0.49.0 — SOC operations persistence.
-- Additive migration: no existing telemetry, enrollment, policy, incident, command or audit rows are deleted.

create table if not exists soc_response_campaigns (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  name text not null,
  command_type text not null,
  state text not null,
  reason text not null,
  requested_by text not null,
  dry_run boolean not null default true,
  target_count integer not null default 0,
  queued_count integer not null default 0,
  approval_pending_count integer not null default 0,
  completed_count integer not null default 0,
  failed_count integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, id),
  check (state in ('draft','queued','running','completed','partial','failed','cancelled'))
);
create index if not exists soc_response_campaigns_scope_time_idx
  on soc_response_campaigns (tenant_id, organization_id, environment_id, created_at desc);

create table if not exists soc_response_campaign_targets (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  campaign_id text not null,
  agent_id text not null,
  device_id text not null,
  state text not null,
  command_id text,
  failure_reason text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, campaign_id, agent_id),
  foreign key (tenant_id, campaign_id)
    references soc_response_campaigns (tenant_id, id)
    on delete cascade,
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists soc_response_campaign_targets_agent_idx
  on soc_response_campaign_targets (tenant_id, agent_id, updated_at desc);

create table if not exists agent_policy_versions (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  policy_id text not null,
  version integer not null,
  state text not null,
  created_by text not null,
  created_at timestamptz not null,
  published_at timestamptz,
  record jsonb not null,
  primary key (tenant_id, organization_id, environment_id, policy_id, version),
  check (state in ('draft','published','superseded'))
);
create index if not exists agent_policy_versions_scope_time_idx
  on agent_policy_versions (tenant_id, organization_id, environment_id, created_at desc);

create table if not exists agent_policy_rollouts (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  policy_id text not null,
  version integer not null,
  strategy text not null,
  state text not null,
  requested_by text not null,
  target_count integer not null default 0,
  acknowledged_count integer not null default 0,
  failed_count integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, id),
  check (strategy in ('canary','pilot','broad')),
  check (state in ('pending','running','completed','partial','paused','failed'))
);
create index if not exists agent_policy_rollouts_scope_time_idx
  on agent_policy_rollouts (tenant_id, organization_id, environment_id, created_at desc);

create table if not exists agent_policy_rollout_targets (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  rollout_id text not null,
  agent_id text not null,
  device_id text not null,
  expected_version integer not null,
  state text not null,
  acknowledged_at timestamptz,
  failure_reason text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, rollout_id, agent_id),
  foreign key (tenant_id, rollout_id)
    references agent_policy_rollouts (tenant_id, id)
    on delete cascade,
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists agent_policy_rollout_targets_agent_idx
  on agent_policy_rollout_targets (tenant_id, agent_id, updated_at desc);

create table if not exists exposure_provider_cache (
  cache_key text primary key,
  provider text not null,
  fetched_at timestamptz not null,
  expires_at timestamptz not null,
  record jsonb not null
);
create index if not exists exposure_provider_cache_expiry_idx
  on exposure_provider_cache (expires_at);

create table if not exists exposure_cpe_cache (
  cpe_name text primary key,
  provider text not null,
  fetched_at timestamptz not null,
  expires_at timestamptz not null,
  record jsonb not null
);
create index if not exists exposure_cpe_cache_expiry_idx
  on exposure_cpe_cache (expires_at);

create table if not exists hunting_saved_queries (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  name text not null,
  description text not null,
  owner_id text not null,
  visibility text not null,
  query jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (tenant_id, id),
  check (visibility in ('private','team'))
);
create index if not exists hunting_saved_queries_scope_time_idx
  on hunting_saved_queries (tenant_id, organization_id, environment_id, updated_at desc);

create table if not exists hunting_query_runs (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  saved_query_id text,
  actor_id text not null,
  table_name text not null,
  row_count integer not null,
  filter_count integer not null,
  time_range_hours integer not null,
  duration_ms integer not null,
  query jsonb not null,
  observed_at timestamptz not null,
  primary key (tenant_id, id)
);
create index if not exists hunting_query_runs_scope_time_idx
  on hunting_query_runs (tenant_id, organization_id, environment_id, observed_at desc);

-- Fleet-scale hunting indexes over retained endpoint evidence.
create index if not exists telemetry_events_device_time_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record ->> 'deviceId'), occurred_at desc);
create index if not exists telemetry_events_causality_time_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record -> 'causality' ->> 'id'), occurred_at desc);
create index if not exists telemetry_events_rule_time_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record -> 'metadata' ->> 'detectionRuleId'), occurred_at desc);
create index if not exists telemetry_events_record_gin_idx
  on telemetry_events using gin (record jsonb_path_ops);
create index if not exists security_audit_events_type_time_idx
  on security_audit_events (tenant_id, organization_id, environment_id, event_type, occurred_at desc);
