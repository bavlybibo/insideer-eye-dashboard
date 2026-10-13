-- INSIDEER EYE 0.62.0 — Open Data Fabric & Integrations.
-- OCSF-aligned security event normalization remains separate from OpenTelemetry platform observability.
-- Secrets are references/digests only; plaintext connector credentials are never persisted.

create table if not exists integration_connectors (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  name text not null,
  kind text not null,
  direction text not null check (direction in ('ingest','egress','bidirectional')),
  transport text not null check (transport in ('poll','webhook','http_push','export')),
  state text not null check (state in ('draft','enabled','disabled','degraded','error')),
  health text not null check (health in ('healthy','no_data','degraded','error','not_configured')),
  mapping_profile text not null,
  base_url text,
  secret_ref text,
  token_sha256 text,
  schedule_minutes integer check (schedule_minutes is null or schedule_minutes between 5 and 1440),
  next_sync_at timestamptz,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_event_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null,
  unique (tenant_id, organization_id, environment_id, name)
);
create index if not exists integration_connectors_scope_idx
  on integration_connectors (tenant_id, organization_id, environment_id, state, kind, updated_at desc);

create table if not exists integration_events (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  connector_id text not null references integration_connectors(id) on delete restrict,
  source_event_id text not null,
  event_kind text not null,
  ocsf_class_uid integer not null,
  observed_at timestamptz not null,
  ingested_at timestamptz not null,
  severity text not null,
  source_payload_sha256 text not null,
  record jsonb not null,
  unique (tenant_id, organization_id, environment_id, connector_id, source_event_id)
);
create index if not exists integration_events_scope_time_idx
  on integration_events (tenant_id, organization_id, environment_id, observed_at desc, event_kind);
create index if not exists integration_events_ocsf_idx
  on integration_events (tenant_id, organization_id, environment_id, ocsf_class_uid, observed_at desc);

create table if not exists integration_activity (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  connector_id text references integration_connectors(id) on delete set null,
  event_type text not null,
  actor_id text not null,
  what text not null,
  why text not null,
  evidence jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null
);
create index if not exists integration_activity_scope_idx
  on integration_activity (tenant_id, organization_id, environment_id, occurred_at desc);

create table if not exists integration_deliveries (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  connector_id text not null references integration_connectors(id) on delete restrict,
  kind text not null check (kind in ('servicenow_record','jira_issue','siem_event_batch')),
  state text not null check (state in ('queued','delivering','succeeded','failed')),
  attempts integer not null default 0 check (attempts between 0 and 12),
  payload jsonb not null,
  last_error text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  delivered_at timestamptz,
  record jsonb not null
);
create index if not exists integration_deliveries_scope_idx
  on integration_deliveries (tenant_id, organization_id, environment_id, state, created_at desc);

-- Minimal cross-scope scheduler discovery index. It intentionally contains no connector URL,
-- credentials, mappings, event data, delivery payloads, or other integration content.
create table if not exists integration_schedule_index (
  connector_id text primary key references integration_connectors(id) on delete cascade,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  state text not null,
  transport text not null,
  connector_version integer not null,
  next_sync_at timestamptz,
  lease_id text,
  lease_until timestamptz,
  updated_at timestamptz not null
);
create index if not exists integration_schedule_due_idx
  on integration_schedule_index (next_sync_at, connector_id)
  where state='enabled' and transport='poll';

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['integration_connectors','integration_events','integration_activity','integration_deliveries'] LOOP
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

comment on table integration_connectors is 'Tenant-scoped connector control plane. Credentials are secret references or digests, never plaintext.';
comment on table integration_events is 'Canonical security events with OCSF mapping/provenance. Raw source payload is not retained by default.';
comment on table integration_schedule_index is 'Minimal internal scheduling metadata only; no integration secrets or event content.';
comment on table integration_deliveries is 'Governed outbound integration delivery attempts and receipts.';
