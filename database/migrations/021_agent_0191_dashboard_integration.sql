-- INSIDEER EYE 0.63.2 — Native Agent 0.19.1 integration.
-- Additive operational storage for adaptive performance, endpoint operations,
-- bounded evidence snapshots, Local Technician Mode, and attended-support provider truth.

alter table agent_policy_overrides add column if not exists performance jsonb not null default '{}'::jsonb;
alter table agent_policy_overrides add column if not exists ai_governance jsonb not null default '{}'::jsonb;
alter table agent_policy_overrides add column if not exists sensitive_data_guard jsonb not null default '{}'::jsonb;
alter table agent_policy_overrides add column if not exists endpoint_operations jsonb not null default '{}'::jsonb;

create table if not exists agent_fleet_performance_reports (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  device_id text not null,
  observed_at timestamptz not null,
  record jsonb not null,
  received_at timestamptz not null default now(),
  unique (tenant_id, agent_id, observed_at)
);
create index if not exists agent_fleet_performance_recent_idx
  on agent_fleet_performance_reports (tenant_id, organization_id, environment_id, observed_at desc);
create index if not exists agent_fleet_performance_agent_idx
  on agent_fleet_performance_reports (tenant_id, agent_id, observed_at desc);

create table if not exists agent_endpoint_operations_reports (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  device_id text not null,
  observed_at timestamptz not null,
  record jsonb not null,
  received_at timestamptz not null default now(),
  unique (tenant_id, agent_id, observed_at)
);
create index if not exists agent_endpoint_operations_recent_idx
  on agent_endpoint_operations_reports (tenant_id, organization_id, environment_id, observed_at desc);
create index if not exists agent_endpoint_operations_agent_idx
  on agent_endpoint_operations_reports (tenant_id, agent_id, observed_at desc);

create table if not exists agent_endpoint_operations_actions (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  device_id text not null,
  kind text not null check (kind in ('patch_scan','patch_install','software_install','software_update','software_uninstall','self_heal')),
  action text not null,
  target text not null default '',
  reason text not null,
  actor text not null,
  provider text not null default 'provider_required',
  state text not null check (state in ('pending','delivered','completed','provider_required','suppressed','escalated','failed','cancelled')),
  provider_attested boolean,
  summary text,
  record jsonb not null default '{}'::jsonb,
  created_at timestamptz not null,
  delivered_at timestamptz,
  last_delivery_at timestamptz,
  delivery_attempts integer not null default 0 check (delivery_attempts >= 0),
  observed_at timestamptz
);
create index if not exists agent_endpoint_operations_actions_pending_idx
  on agent_endpoint_operations_actions (tenant_id, agent_id, state, created_at);

create table if not exists agent_evidence_snapshots (
  evidence_id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  device_id text not null,
  alert_id text not null,
  source_event_id text,
  causality_id text,
  rule_id text not null,
  trigger_severity text not null check (trigger_severity in ('high','critical')),
  risk_score integer not null check (risk_score between 0 and 100),
  captured_at timestamptz not null,
  offset_seconds integer not null check (offset_seconds between 0 and 30),
  width integer not null check (width between 1 and 16384),
  height integer not null check (height between 1 and 16384),
  display_count integer not null check (display_count between 1 and 32),
  sha256 text not null check (sha256 ~ '^[a-fA-F0-9]{64}$'),
  size_bytes integer not null check (size_bytes between 1 and 4194304),
  retention_until timestamptz not null,
  privacy_state text not null,
  foreground_process text,
  transport text not null check (transport='jpeg-evidence-v1'),
  image_bytes bytea not null check (octet_length(image_bytes) between 1 and 4194304),
  stored_at timestamptz not null default now()
);
create index if not exists agent_evidence_snapshot_agent_idx
  on agent_evidence_snapshots (tenant_id, agent_id, captured_at desc);
create index if not exists agent_evidence_snapshot_alert_idx
  on agent_evidence_snapshots (tenant_id, alert_id, captured_at desc);
create index if not exists agent_evidence_snapshot_retention_idx
  on agent_evidence_snapshots (tenant_id, retention_until);

create table if not exists agent_technician_access (
  challenge_id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  device_id text not null,
  state text not null check (state in ('locked','challenge_pending','authorized','expired','revoked','failed')),
  session_id text,
  requested_at timestamptz not null,
  challenge_expires_at timestamptz,
  failed_code_attempts integer not null default 0 check (failed_code_attempts between 0 and 5),
  granted_at timestamptz,
  expires_at timestamptz,
  ended_at timestamptz,
  record jsonb not null,
  updated_at timestamptz not null
);
create unique index if not exists agent_technician_access_session_idx
  on agent_technician_access (tenant_id, session_id) where session_id is not null;
create index if not exists agent_technician_access_agent_idx
  on agent_technician_access (tenant_id, agent_id, updated_at desc);

create table if not exists remote_support_provider_events (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  session_id text not null references remote_support_sessions(id) on delete cascade,
  agent_id text not null references managed_agents(id) on delete cascade,
  sequence bigint generated always as identity,
  kind text not null check (kind in ('input','it_action')),
  record jsonb not null,
  state text not null default 'pending' check (state in ('pending','delivered','completed','cancelled')),
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  completed_at timestamptz
);
create index if not exists remote_support_provider_event_wait_idx
  on remote_support_provider_events (tenant_id, session_id, agent_id, sequence);

create unlogged table if not exists remote_support_live_frames (
  session_id text primary key references remote_support_sessions(id) on delete cascade,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  captured_at timestamptz not null,
  width integer not null check (width between 1 and 16384),
  height integer not null check (height between 1 and 16384),
  display_count integer not null check (display_count between 1 and 32),
  transport text not null check (transport='jpeg-frame-v1'),
  sha256 text not null,
  image_bytes bytea not null check (octet_length(image_bytes) between 1 and 4194304),
  updated_at timestamptz not null default now()
);

-- 0.63 classification table already exists. Register every new scoped surface explicitly.
insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values
 ('agent_fleet_performance_reports','environment','customer_operational','force_rls',true,'Adaptive performance evidence is bound to an exact tenant, organization and environment.',now()),
 ('agent_endpoint_operations_reports','environment','customer_operational','force_rls',true,'Endpoint operations evidence is bound to an exact tenant, organization and environment.',now()),
 ('agent_endpoint_operations_actions','environment','customer_operational','force_rls',true,'Typed endpoint-operations actions are scoped and never form a generic remote shell.',now()),
 ('agent_evidence_snapshots','environment','customer_operational','force_rls',true,'Bounded High/Critical policy-triggered JPEG evidence is scoped and is not continuous recording.',now()),
 ('agent_technician_access','environment','customer_operational','force_rls',true,'Local Technician Mode challenges and grants are device-scoped, short-lived and audited.',now()),
 ('remote_support_provider_events','environment','customer_operational','force_rls',true,'Attended-support provider events exist only inside an employee-consented session.',now()),
 ('remote_support_live_frames','environment','customer_operational','force_rls',true,'Only the latest attended-support frame is retained; this is not a recording store.',now())
on conflict(table_name) do update set
 scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
 contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'agent_fleet_performance_reports','agent_endpoint_operations_reports','agent_endpoint_operations_actions',
    'agent_evidence_snapshots','agent_technician_access','remote_support_provider_events','remote_support_live_frames'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (
      select 1 from pg_policies where schemaname=current_schema() and tablename=t and policyname='insideer_scope_policy'
    ) THEN
      EXECUTE format(
        'CREATE POLICY insideer_scope_policy ON %I USING (insideer_scope_matches(tenant_id, organization_id, environment_id)) WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id))', t
      );
    END IF;
  END LOOP;
END $$;

comment on table agent_evidence_snapshots is 'Bounded policy-triggered High/Critical visual evidence. Never continuous desktop recording.';
comment on table remote_support_live_frames is 'UNLOGGED latest-frame attended remote-support transport state only. Rows are overwritten, excluded from backups and removed when the session pauses/ends.';
comment on table agent_endpoint_operations_actions is 'Typed patch/software/self-healing actions only; no arbitrary command or executable payload is accepted.';
