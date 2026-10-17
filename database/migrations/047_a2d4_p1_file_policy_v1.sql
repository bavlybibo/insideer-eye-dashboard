-- A2D4 P1 bounded File Policy V1. Conditions remain evidence-classified and
-- enforcement composes existing typed Agent commands; no arbitrary execution.

create table if not exists file_policies (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  name text not null,
  state text not null check (state in ('draft','enabled','disabled','invalid')),
  mode text not null check (mode in ('preview','enforce')),
  action text not null check (action in ('audit','alert','block_hash','quarantine','removable_read_only','deny_removable_storage')),
  priority integer not null check (priority between 1 and 1000),
  revision integer not null check (revision > 0),
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null
);
create index if not exists file_policies_scope_priority_idx
  on file_policies (tenant_id, organization_id, environment_id, state, priority, updated_at desc);

create table if not exists file_policy_matches (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  policy_id text not null references file_policies(id) on delete cascade,
  policy_revision integer not null,
  event_id text not null,
  agent_id text not null references managed_agents(id) on delete cascade,
  device_id text not null,
  action text not null,
  action_state text not null check (action_state in ('preview','recorded','approval_pending','queued','completed','failed','unavailable')),
  command_id text,
  truth_class text not null,
  matched_at timestamptz not null,
  record jsonb not null,
  unique (tenant_id, organization_id, environment_id, policy_id, policy_revision, event_id)
);
create index if not exists file_policy_matches_scope_recent_idx
  on file_policy_matches (tenant_id, organization_id, environment_id, matched_at desc);
create index if not exists file_policy_matches_policy_idx
  on file_policy_matches (tenant_id, policy_id, matched_at desc);

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values
 ('file_policies','environment','customer_operational','force_rls',true,'Versioned bounded file policy definitions are isolated to an exact tenant, organization and environment.',now()),
 ('file_policy_matches','environment','customer_operational','force_rls',true,'File policy match and command receipts are bound to exact scoped source events.',now())
on conflict(table_name) do update set
 scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
 contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['file_policies','file_policy_matches'] LOOP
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

comment on table file_policies is 'A2D4 P1 evidence-classified File Policy V1; unsupported provenance cannot be enabled as authoritative enforcement.';
comment on table file_policy_matches is 'Idempotent File Policy V1 match, action, verification and rollback receipts.';
