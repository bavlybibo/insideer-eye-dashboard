create table if not exists telemetry_events (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  event_type text not null,
  occurred_at timestamptz not null,
  truth_state text not null,
  simulated_scenario_id text,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id)
);
create index if not exists telemetry_events_scope_time_idx
  on telemetry_events (tenant_id, organization_id, environment_id, occurred_at desc);
create index if not exists telemetry_events_subject_idx
  on telemetry_events (tenant_id, (record ->> 'userId'), (record ->> 'deviceId'));

create table if not exists detections (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

create table if not exists risk_assessments (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

create table if not exists insider_incidents (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  status text not null,
  severity text not null,
  related_user_id text,
  related_device_id text,
  truth_state text not null,
  updated_at timestamptz not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id)
);
create index if not exists insider_incidents_scope_updated_idx
  on insider_incidents (tenant_id, organization_id, environment_id, updated_at desc);

create table if not exists incident_evidence (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  incident_id text not null,
  event_id text not null,
  observed_at timestamptz not null,
  truth_state text not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, incident_id)
    references insider_incidents (tenant_id, id)
    on delete cascade
);
create index if not exists incident_evidence_incident_idx
  on incident_evidence (tenant_id, incident_id, observed_at);

create table if not exists response_actions (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  incident_id text not null,
  state text not null,
  version integer not null,
  updated_at timestamptz not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, incident_id)
    references insider_incidents (tenant_id, id)
    on delete cascade
);

create table if not exists security_audit_events (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  event_type text not null,
  actor_id text,
  occurred_at timestamptz not null,
  outcome text not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id)
);
create index if not exists security_audit_events_scope_time_idx
  on security_audit_events (tenant_id, organization_id, environment_id, occurred_at desc);

create table if not exists auth_sessions (
  id text primary key,
  token_hash text unique not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  user_id text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  record jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists auth_sessions_user_idx
  on auth_sessions (tenant_id, user_id, expires_at desc);
