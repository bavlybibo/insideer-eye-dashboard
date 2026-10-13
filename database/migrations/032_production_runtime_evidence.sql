-- INSIDEER EYE 0.63.3 R12 — production runtime evidence and HA instance heartbeats.
-- Runtime instances attest their presence in PostgreSQL. HA claims are derived from observed
-- instance heartbeats + primary/replica evidence, never from an instance-count config flag alone.

create table if not exists platform_runtime_instances (
  instance_id text primary key,
  release_version text not null,
  instance_role text not null default 'dashboard' check (instance_role in ('dashboard','scheduler')),
  hostname text not null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists platform_runtime_instances_last_seen_idx
  on platform_runtime_instances (instance_role, last_seen_at desc);

insert into platform_table_classification (
  table_name, scope_class, data_class, isolation_strategy,
  contains_customer_data, rationale, updated_at
) values (
  'platform_runtime_instances','global','platform_runtime','restricted_global_system_table',false,
  'Deployment-global runtime heartbeat evidence used for readiness and HA truth. Contains no customer content.',now()
)
on conflict (table_name) do update set
  scope_class=excluded.scope_class,
  data_class=excluded.data_class,
  isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,
  rationale=excluded.rationale,
  updated_at=excluded.updated_at;

revoke all on table platform_runtime_instances from public;
comment on table platform_runtime_instances is
  'R12 DB-backed runtime heartbeat evidence. External HA is ready only when multiple fresh dashboard instances and replica evidence are observed.';
