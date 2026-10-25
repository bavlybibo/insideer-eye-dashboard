-- Operational alert lifecycle state. Alert evidence remains in immutable telemetry_events.
create table if not exists operational_alert_states (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  fingerprint text not null,
  status text not null default 'new',
  owner_id text,
  note text,
  suppressed_until timestamptz,
  incident_id text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, organization_id, environment_id, fingerprint),
  check (status in ('new','acknowledged','investigating','resolved','suppressed'))
);
create index if not exists operational_alert_states_scope_status_idx
  on operational_alert_states (tenant_id, organization_id, environment_id, status, updated_at desc);
