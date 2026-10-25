-- INSIDEER EYE Phase 0 — durable telemetry processing truth ledger.
-- A stored telemetry event is not considered fully processed until deterministic downstream
-- products complete. The ledger makes stored-but-incomplete work explicit and retryable.

create table if not exists telemetry_processing_state (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  event_id text not null,
  state text not null check (state in ('pending','processing','processed','retryable_failure','permanent_rejection','legacy_unknown')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  last_error_detail text,
  last_attempt_at timestamptz,
  processed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, event_id),
  foreign key (tenant_id, event_id) references telemetry_events(tenant_id, id) on delete cascade
);

create index if not exists telemetry_processing_state_recovery_idx
  on telemetry_processing_state (tenant_id, organization_id, environment_id, state, updated_at)
  where state in ('pending','processing','retryable_failure','legacy_unknown');

-- Historical telemetry is intentionally NOT backfilled in this migration.
-- Phase 0B uses a bounded, resumable operational backfill so upgrading a large retained
-- telemetry table never depends on one unbounded deployment transaction.

alter table telemetry_processing_state enable row level security;
alter table telemetry_processing_state force row level security;
drop policy if exists insideer_scope_policy on telemetry_processing_state;
create policy insideer_scope_policy on telemetry_processing_state
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

insert into platform_table_classification(
  table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at
) values (
  'telemetry_processing_state','environment','customer_operational','force_rls',true,
  'Durable state proving whether a retained endpoint event completed required downstream processing; no raw payload is duplicated.',now()
)
on conflict(table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;
