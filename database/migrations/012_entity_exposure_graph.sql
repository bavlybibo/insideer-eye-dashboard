-- INSIDEER EYE 0.52.0 — Entity & Exposure Graph.
-- Additive migration. Business criticality is stored separately from security risk.
-- Attack paths are computed from scoped evidence at query time and are not persisted as facts.

create table if not exists soc_entity_criticality (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  entity_type text not null,
  entity_id text not null,
  display_name text,
  criticality text not null,
  source text not null,
  rationale text not null default '',
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, organization_id, environment_id, entity_type, entity_id),
  check (entity_type in ('user','device','process','file','ip','domain','software','vulnerability','application')),
  check (criticality in ('tier0','tier1','tier2','tier3','unclassified')),
  check (source in ('manual','imported'))
);

create index if not exists soc_entity_criticality_scope_level_idx
  on soc_entity_criticality (tenant_id, organization_id, environment_id, criticality, updated_at desc);

create index if not exists telemetry_events_user_time_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record ->> 'userId'), occurred_at desc);
create index if not exists telemetry_events_process_entity_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record -> 'entityIds' ->> 'process'), occurred_at desc);
create index if not exists telemetry_events_file_entity_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record -> 'entityIds' ->> 'file'), occurred_at desc);
create index if not exists telemetry_events_destination_entity_idx
  on telemetry_events (tenant_id, organization_id, environment_id, (record -> 'entityIds' ->> 'destination'), occurred_at desc);
