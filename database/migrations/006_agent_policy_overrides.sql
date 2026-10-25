-- Live Agent policy controls authored from the INSIDEER EYE control plane.
-- Only controls already enforced by Agent 0.4.1 are persisted here.
create table if not exists agent_policy_overrides (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  policy_id text not null,
  version integer not null default 1,
  risk jsonb not null,
  dashboard_controls jsonb not null,
  updated_by text not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, organization_id, environment_id, policy_id)
);
create index if not exists agent_policy_overrides_scope_idx
  on agent_policy_overrides (tenant_id, organization_id, environment_id, updated_at desc);
