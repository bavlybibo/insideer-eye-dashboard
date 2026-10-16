-- INSIDEER EYE 0.50.0 — GA readiness persistence.
-- Additive migration. Existing endpoint, incident, policy, audit, hunting and response evidence is preserved.

create table if not exists hunting_schedules (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  saved_query_id text not null,
  owner_id text not null,
  state text not null,
  cadence_minutes integer not null,
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  last_state text,
  failure_count integer not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, id),
  foreign key (tenant_id, saved_query_id)
    references hunting_saved_queries (tenant_id, id)
    on delete cascade,
  check (state in ('enabled','paused')),
  check (cadence_minutes between 60 and 10080)
);
create index if not exists hunting_schedules_due_idx
  on hunting_schedules (state, next_run_at);
create index if not exists hunting_schedules_scope_idx
  on hunting_schedules (tenant_id, organization_id, environment_id, updated_at desc);

create table if not exists hunting_schedule_runs (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  schedule_id text not null,
  hunting_run_id text,
  state text not null,
  row_count integer not null default 0,
  duration_ms integer not null default 0,
  failure_reason text,
  started_at timestamptz not null,
  finished_at timestamptz,
  record jsonb not null,
  primary key (tenant_id, id),
  foreign key (tenant_id, schedule_id)
    references hunting_schedules (tenant_id, id)
    on delete cascade,
  check (state in ('running','completed','failed'))
);
create index if not exists hunting_schedule_runs_scope_idx
  on hunting_schedule_runs (tenant_id, organization_id, environment_id, started_at desc);

create table if not exists soc_export_receipts (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  resource_type text not null,
  export_format text not null,
  row_count integer not null,
  actor_id text not null,
  sha256 text not null,
  generated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, id),
  check (resource_type in ('fleet','detections','audit','hunts','slo')),
  check (export_format in ('csv','json'))
);
create index if not exists soc_export_receipts_scope_idx
  on soc_export_receipts (tenant_id, organization_id, environment_id, generated_at desc);

create table if not exists agent_update_ring_assignments (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  device_id text not null,
  desired_ring text not null,
  target_version text,
  state text not null,
  assigned_by text not null,
  assigned_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, agent_id),
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade,
  check (desired_ring in ('canary','pilot','broad','stable','manual','hold')),
  check (state in ('planned','aligned','drifted','blocked'))
);
create index if not exists agent_update_ring_assignments_scope_idx
  on agent_update_ring_assignments (tenant_id, organization_id, environment_id, updated_at desc);

create table if not exists ga_drill_runs (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  drill_type text not null,
  state text not null,
  actor_id text not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  evidence jsonb not null,
  record jsonb not null,
  primary key (tenant_id, id),
  check (drill_type in ('console_restart','agent_reconnect','database_reconnect','queue_backlog')),
  check (state in ('running','passed','failed','aborted'))
);
create index if not exists ga_drill_runs_scope_idx
  on ga_drill_runs (tenant_id, organization_id, environment_id, started_at desc);


create table if not exists ga_scale_runs (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  state text not null,
  actor_id text not null,
  duration_seconds integer not null,
  sample_count integer not null,
  failure_count integer not null,
  p95_health_ms integer not null,
  max_queue_depth integer not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  evidence jsonb not null,
  record jsonb not null,
  primary key (tenant_id, id),
  check (state in ('running','passed','failed','aborted'))
);
create index if not exists ga_scale_runs_scope_idx
  on ga_scale_runs (tenant_id, organization_id, environment_id, started_at desc);

create index if not exists agent_heartbeats_scope_agent_received_cover_idx
  on agent_heartbeats (tenant_id, organization_id, environment_id, agent_id, received_at desc);
create index if not exists agent_commands_completion_latency_idx
  on agent_commands (tenant_id, organization_id, environment_id, created_at, completed_at)
  where completed_at is not null;
create index if not exists hunting_query_runs_duration_idx
  on hunting_query_runs (tenant_id, organization_id, environment_id, observed_at desc, duration_ms);
