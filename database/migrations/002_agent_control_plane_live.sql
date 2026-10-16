-- INSIDEER EYE — Agent Control Plane PostgreSQL persistence for live endpoint enrollment and operations.
-- Migration 001 is intentionally left unchanged.

create table if not exists agent_enrollments (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  state text not null,
  hostname text not null,
  os text not null,
  architecture text not null,
  channel text not null,
  policy_id text not null,
  department_id text not null,
  site_id text not null,
  enrollment_method text not null,
  token_hash text not null,
  token_prefix text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  cancelled_at timestamptz,
  failed_at timestamptz,
  requested_by text not null,
  reason text not null,
  idempotency_key text not null,
  audit_reference text not null,
  last_transition_at timestamptz not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, idempotency_key)
);
create unique index if not exists agent_enrollments_global_id_idx on agent_enrollments (id);
create index if not exists agent_enrollments_scope_state_expiry_idx
  on agent_enrollments (tenant_id, organization_id, environment_id, state, expires_at);
create index if not exists agent_enrollments_expiry_idx on agent_enrollments (expires_at);

create table if not exists managed_agents (
  id text not null,
  device_id text not null,
  enrollment_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  hostname text not null,
  os text not null,
  architecture text not null,
  channel text not null,
  version text not null,
  latest_version text not null,
  status text not null,
  health_score integer not null,
  first_connected_at timestamptz not null,
  last_heartbeat_at timestamptz,
  last_event_at timestamptz,
  policy_id text not null,
  policy_version text not null,
  policy_state text not null,
  telemetry_state text not null,
  queued_telemetry_events integer not null default 0,
  department_id text not null,
  department_name text not null,
  site_id text not null,
  site_name text not null,
  owner text not null,
  installation_source text not null,
  capabilities jsonb not null,
  sensor_states jsonb not null,
  integrity_state text not null,
  last_error text,
  record jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, device_id),
  foreign key (tenant_id, enrollment_id)
    references agent_enrollments (tenant_id, id)
);
create unique index if not exists managed_agents_global_id_idx on managed_agents (id);
create index if not exists managed_agents_scope_status_idx
  on managed_agents (tenant_id, organization_id, environment_id, status, updated_at desc);
create index if not exists managed_agents_heartbeat_idx
  on managed_agents (tenant_id, last_heartbeat_at desc);

create table if not exists agent_credentials (
  id text primary key,
  agent_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  key_id text unique not null,
  secret_hash text not null,
  secret_prefix text not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  rotation_number integer not null,
  record jsonb not null,
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists agent_credentials_agent_idx
  on agent_credentials (tenant_id, organization_id, environment_id, agent_id, expires_at desc);

create table if not exists agent_heartbeats (
  id text not null,
  agent_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  observed_at timestamptz not null,
  received_at timestamptz not null,
  agent_version text not null,
  uptime_seconds bigint not null,
  agent_cpu_percent numeric not null,
  agent_memory_bytes bigint not null,
  queue_depth integer not null,
  policy_id text not null,
  policy_version text not null,
  policy_state text not null,
  telemetry_last_event_at timestamptz,
  clock_skew_seconds integer not null,
  self_integrity_state text not null,
  queue_integrity_hash text,
  restart_count integer not null,
  sensor_states jsonb not null,
  last_error text,
  record jsonb not null,
  primary key (tenant_id, agent_id, id),
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists agent_heartbeats_scope_received_idx
  on agent_heartbeats (tenant_id, organization_id, environment_id, received_at desc);
create index if not exists agent_heartbeats_agent_received_idx
  on agent_heartbeats (tenant_id, agent_id, received_at desc);
create index if not exists agent_heartbeats_recent_idx
  on agent_heartbeats (received_at desc);

create table if not exists agent_commands (
  id text not null,
  agent_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  command_type text not null,
  state text not null,
  reason text not null,
  parameters jsonb not null,
  requested_by text not null,
  approved_by text,
  idempotency_key text not null,
  created_at timestamptz not null,
  approved_at timestamptz,
  queued_at timestamptz,
  delivered_at timestamptz,
  acknowledged_at timestamptz,
  started_at timestamptz,
  verification_started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  cancelled_at timestamptz,
  expires_at timestamptz not null,
  agent_result jsonb,
  failure_reason text,
  verification_summary text,
  verification_hash text,
  audit_reference text not null,
  version integer not null,
  record jsonb not null,
  updated_at timestamptz not null,
  primary key (tenant_id, id),
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade,
  check (command_type in (
    'collect_snapshot', 'refresh_policy', 'flush_event_queue',
    'restart_agent', 'run_connection_test'
  ))
);
create unique index if not exists agent_commands_global_id_idx on agent_commands (id);
create index if not exists agent_commands_agent_state_idx
  on agent_commands (tenant_id, agent_id, state, created_at);
create index if not exists agent_commands_scope_updated_idx
  on agent_commands (tenant_id, organization_id, environment_id, updated_at desc);

create table if not exists agent_command_events (
  id text not null,
  command_id text not null,
  agent_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  previous_state text,
  new_state text not null,
  actor_type text not null,
  actor_id text not null,
  reason text not null,
  observed_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, id),
  foreign key (tenant_id, command_id)
    references agent_commands (tenant_id, id)
    on delete cascade,
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists agent_command_events_command_idx
  on agent_command_events (tenant_id, command_id, observed_at);
create index if not exists agent_command_events_agent_idx
  on agent_command_events (tenant_id, agent_id, observed_at desc);
