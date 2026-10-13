-- A2D3: server-owned Agent management metadata. Canonical Agent/device identity stays immutable.

create table if not exists agent_management_metadata (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  display_name text,
  alias text,
  asset_label text,
  tags jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array'),
  notes text,
  business_owner text,
  team text,
  site_override text,
  business_criticality text not null default 'standard'
    check (business_criticality in ('low','standard','high','critical')),
  version bigint not null default 1 check (version > 0),
  updated_by text not null,
  update_reason text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id,organization_id,environment_id,agent_id),
  foreign key (tenant_id,agent_id) references managed_agents(tenant_id,id) on delete cascade
);

create index if not exists agent_management_metadata_owner_idx
  on agent_management_metadata (tenant_id,organization_id,environment_id,business_owner,team);
create index if not exists agent_management_metadata_tags_idx
  on agent_management_metadata using gin (tags);

alter table agent_management_metadata enable row level security;
alter table agent_management_metadata force row level security;
drop policy if exists insideer_scope_policy on agent_management_metadata;
create policy insideer_scope_policy on agent_management_metadata
using (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')
  and organization_id = nullif(current_setting('app.organization_id', true), '')
  and environment_id = nullif(current_setting('app.environment_id', true), '')
)
with check (
  tenant_id = nullif(current_setting('app.tenant_id', true), '')
  and organization_id = nullif(current_setting('app.organization_id', true), '')
  and environment_id = nullif(current_setting('app.environment_id', true), '')
);

insert into platform_table_classification (
  table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at
) values (
  'agent_management_metadata','environment','operational_metadata','force_rls',true,
  'Mutable operator-owned labels kept separate from immutable Agent, device, credential and enrollment identity.',now()
)
on conflict (table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;
