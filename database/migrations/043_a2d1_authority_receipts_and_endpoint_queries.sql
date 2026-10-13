-- A2D1: retained Agent authority receipts and bounded endpoint-observation query support.

create table if not exists agent_authority_receipts (
  id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  receipt_type text not null check (receipt_type in ('heartbeat','policy')),
  protocol text not null check (protocol in ('authority-bound-v2','policy-authority-bound-v1')),
  subject_id text not null,
  correlation_id text,
  authority_version text not null,
  authority_bundle_sha256 text not null check (authority_bundle_sha256 ~ '^[a-f0-9]{64}$'),
  payload_sha256 text check (payload_sha256 is null or payload_sha256 ~ '^[a-f0-9]{64}$'),
  audience_device_id text not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > issued_at),
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id,id),
  foreign key (tenant_id,agent_id) references managed_agents(tenant_id,id) on delete restrict
);

create index if not exists agent_authority_receipts_agent_time_idx
  on agent_authority_receipts (tenant_id,organization_id,environment_id,agent_id,issued_at desc);
create index if not exists agent_authority_receipts_subject_idx
  on agent_authority_receipts (tenant_id,agent_id,receipt_type,subject_id,issued_at desc);

alter table agent_authority_receipts enable row level security;
alter table agent_authority_receipts force row level security;
drop policy if exists insideer_scope_policy on agent_authority_receipts;
create policy insideer_scope_policy on agent_authority_receipts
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

create index if not exists telemetry_events_endpoint_kind_time_idx
  on telemetry_events (
    tenant_id,organization_id,environment_id,(record ->> 'deviceId'),event_type,occurred_at desc,id
  );

insert into platform_table_classification (
  table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at
) values (
  'agent_authority_receipts','environment','security_audit','force_rls',true,
  'Append-only retained heartbeat and policy authority receipts; no endpoint content.',now()
)
on conflict (table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;
