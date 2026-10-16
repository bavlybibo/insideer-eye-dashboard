-- INSIDEER EYE 0.58.0 — Detection Engineering & Hunt-to-Rule.
-- Additive only. Saved hunts and historical query runs remain intact.

create table if not exists detection_rules (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  name text not null,
  description text not null default '',
  owner_id text not null,
  source_hunt_id text,
  state text not null check (state in ('draft','validated','testing','enabled','disabled','deprecated')),
  health text not null check (health in ('healthy','no_data','query_failing','excessive_volume','never_triggered')),
  severity text not null check (severity in ('low','medium','high','critical')),
  current_version integer not null default 1 check (current_version > 0),
  schedule_minutes integer not null check (schedule_minutes between 5 and 10080),
  lookback_hours integer not null check (lookback_hours between 1 and 168),
  threshold_count integer not null default 1 check (threshold_count between 1 and 10000),
  suppression_minutes integer not null default 60 check (suppression_minutes between 0 and 10080),
  max_alerts_per_run integer not null default 100 check (max_alerts_per_run between 1 and 150),
  next_run_at timestamptz,
  last_validated_at timestamptz,
  last_validated_version integer,
  last_backtest_at timestamptz,
  last_backtest_version integer,
  last_run_at timestamptz,
  last_match_at timestamptz,
  last_run_duration_ms integer,
  last_run_row_count integer,
  last_run_match_count integer,
  consecutive_no_match_runs integer not null default 0 check (consecutive_no_match_runs >= 0),
  last_error text,
  record jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (tenant_id, organization_id, environment_id, name),
  foreign key (tenant_id, source_hunt_id) references hunting_saved_queries(tenant_id, id) on delete set null
);
create index if not exists detection_rules_scope_state_idx
  on detection_rules (tenant_id, organization_id, environment_id, state, updated_at desc);
create index if not exists detection_rules_due_idx
  on detection_rules (state, next_run_at) where state='enabled';
create index if not exists detection_rules_health_idx
  on detection_rules (tenant_id, organization_id, environment_id, health, updated_at desc);

-- Minimal scheduler discovery index. This table intentionally contains no query, evidence,
-- exception or rule-definition content. The scheduler claims here, then re-enters the
-- exact tenant/org/environment RLS scope before reading the protected detection rule.
create table if not exists detection_rule_schedule_index (
  rule_id text primary key references detection_rules(id) on delete cascade,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  state text not null check (state in ('draft','validated','testing','enabled','disabled','deprecated')),
  rule_version integer not null check (rule_version > 0),
  schedule_minutes integer not null check (schedule_minutes between 5 and 10080),
  next_run_at timestamptz,
  lease_id text,
  lease_until timestamptz,
  last_claimed_at timestamptz,
  updated_at timestamptz not null
);
create index if not exists detection_rule_schedule_due_idx
  on detection_rule_schedule_index (state, next_run_at, lease_until) where state='enabled';
create index if not exists detection_rule_schedule_scope_idx
  on detection_rule_schedule_index (tenant_id, organization_id, environment_id, updated_at desc);

create table if not exists detection_rule_versions (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  rule_id text not null references detection_rules(id) on delete cascade,
  version integer not null check (version > 0),
  state text not null check (state in ('draft','validated','testing','enabled','disabled','deprecated')),
  created_by text not null,
  change_summary text not null,
  record jsonb not null,
  created_at timestamptz not null,
  primary key (tenant_id, rule_id, version)
);
create index if not exists detection_rule_versions_scope_time_idx
  on detection_rule_versions (tenant_id, organization_id, environment_id, rule_id, created_at desc);

create table if not exists detection_rule_backtests (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  rule_id text not null references detection_rules(id) on delete cascade,
  rule_version integer not null,
  actor_id text not null,
  window_hours integer not null check (window_hours between 1 and 168),
  raw_row_count integer not null default 0,
  eligible_row_count integer not null default 0,
  excluded_row_count integer not null default 0,
  match_count integer not null default 0,
  distinct_devices integer not null default 0,
  distinct_users integer not null default 0,
  duration_ms integer not null default 0,
  volume_state text not null check (volume_state in ('normal','excessive')),
  record jsonb not null,
  created_at timestamptz not null
);
create index if not exists detection_rule_backtests_scope_time_idx
  on detection_rule_backtests (tenant_id, organization_id, environment_id, rule_id, created_at desc);

create table if not exists detection_rule_runs (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  rule_id text not null references detection_rules(id) on delete cascade,
  rule_version integer not null,
  state text not null check (state in ('running','completed','failed')),
  raw_row_count integer not null default 0,
  eligible_row_count integer not null default 0,
  match_count integer not null default 0,
  emitted_count integer not null default 0,
  suppressed_count integer not null default 0,
  duration_ms integer not null default 0,
  error text,
  record jsonb not null,
  started_at timestamptz not null,
  finished_at timestamptz
);
create index if not exists detection_rule_runs_scope_time_idx
  on detection_rule_runs (tenant_id, organization_id, environment_id, rule_id, started_at desc);

create table if not exists detection_rule_emissions (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  rule_id text not null references detection_rules(id) on delete cascade,
  fingerprint text not null,
  first_emitted_at timestamptz not null,
  last_emitted_at timestamptz not null,
  occurrence_count integer not null default 1 check (occurrence_count > 0),
  record jsonb not null,
  primary key (tenant_id, rule_id, fingerprint)
);
create index if not exists detection_rule_emissions_scope_time_idx
  on detection_rule_emissions (tenant_id, organization_id, environment_id, rule_id, last_emitted_at desc);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'detection_rules','detection_rule_versions','detection_rule_backtests',
    'detection_rule_runs','detection_rule_emissions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (
      select 1 from pg_policies
      where schemaname=current_schema() and tablename=t and policyname='insideer_scope_policy'
    ) THEN
      EXECUTE format(
        'CREATE POLICY insideer_scope_policy ON %I USING (insideer_scope_matches(tenant_id, organization_id, environment_id)) WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id))',
        t
      );
    END IF;
  END LOOP;
END $$;

comment on table detection_rules is 'Versioned custom detection rules promoted from bounded hunts or authored directly in the detection engineering workspace.';
comment on table detection_rule_backtests is 'Historical backtest evidence used to assess rule volume and entity impact before enablement.';
comment on table detection_rule_emissions is 'Suppression/deduplication memory for rule-generated alerts; it is not source telemetry.';
comment on table detection_rule_schedule_index is 'Minimal internal scheduler discovery metadata only; protected rule/query/evidence content stays in FORCE-RLS tables.';
