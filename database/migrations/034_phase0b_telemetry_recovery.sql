-- INSIDEER EYE Phase 0B — minimal cross-scope routing metadata for telemetry recovery.
-- The scheduler may claim this table only. Customer telemetry remains protected by FORCE RLS
-- and is loaded by the ordinary runtime role after re-entering the exact tenant/org/environment scope.

create table if not exists telemetry_processing_recovery_index (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  event_id text not null,
  state text not null check (state in ('pending','processing','retryable_failure','legacy_unknown')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  available_at timestamptz not null default now(),
  lease_id text,
  lease_until timestamptz,
  last_claimed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, event_id)
    references telemetry_processing_state(tenant_id, event_id) on delete cascade
);

create index if not exists telemetry_processing_recovery_due_idx
  on telemetry_processing_recovery_index (available_at, lease_until, updated_at)
  where state in ('pending','processing','retryable_failure','legacy_unknown');

create index if not exists telemetry_processing_recovery_scope_idx
  on telemetry_processing_recovery_index
  (tenant_id, organization_id, environment_id, available_at);

alter table telemetry_processing_recovery_index enable row level security;
alter table telemetry_processing_recovery_index force row level security;
drop policy if exists insideer_scope_policy on telemetry_processing_recovery_index;
create policy insideer_scope_policy on telemetry_processing_recovery_index
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

insert into platform_table_classification(
  table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at
) values (
  'telemetry_processing_recovery_index','environment','internal_routing',
  'force_rls_plus_dedicated_scheduler_role',false,
  'Minimal telemetry recovery routing metadata. Scheduler claims scope and event identifiers here, then runtime re-enters FORCE-RLS scope before reading customer telemetry.',now()
)
on conflict(table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;
