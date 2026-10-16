-- Closure Pass 3: certificate-bound Agent device identity lifecycle.
-- TLS verification happens at the trusted mTLS ingress; the application consumes only
-- ingress-authenticated fingerprint metadata and resolves it to a scoped database identity.

create table if not exists agent_device_credentials (
  id text primary key,
  agent_id text not null,
  device_id text not null,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  fingerprint_sha256 text unique not null check (fingerprint_sha256 ~ '^[a-f0-9]{64}$'),
  certificate_serial text,
  status text not null check (status in ('active','rotated','revoked')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  rotated_at timestamptz,
  grace_until timestamptz,
  revoked_at timestamptz,
  last_authenticated_at timestamptz,
  protocol_capabilities text[] not null default array[]::text[],
  record jsonb not null,
  foreign key (tenant_id, agent_id) references managed_agents(tenant_id,id) on delete cascade
);
create index if not exists agent_device_credentials_agent_idx
  on agent_device_credentials(tenant_id,organization_id,environment_id,agent_id,issued_at desc);

alter table agent_device_credentials enable row level security;
alter table agent_device_credentials force row level security;

drop policy if exists insideer_agent_device_fingerprint_lookup on agent_device_credentials;
create policy insideer_agent_device_fingerprint_lookup on agent_device_credentials for select
using (
  fingerprint_sha256 = nullif(current_setting('app.agent_device_fingerprint', true), '')
  or agent_id = nullif(current_setting('app.agent_id', true), '')
  or insideer_scope_matches(tenant_id,organization_id,environment_id)
);

drop policy if exists insideer_agent_device_credential_update on agent_device_credentials;
create policy insideer_agent_device_credential_update on agent_device_credentials for update
using (
  id = nullif(current_setting('app.agent_device_credential_id', true), '')
  or insideer_scope_matches(tenant_id,organization_id,environment_id)
)
with check (
  id = nullif(current_setting('app.agent_device_credential_id', true), '')
  or insideer_scope_matches(tenant_id,organization_id,environment_id)
);

drop policy if exists insideer_agent_device_credential_insert on agent_device_credentials;
create policy insideer_agent_device_credential_insert on agent_device_credentials for insert
with check (insideer_scope_matches(tenant_id,organization_id,environment_id));

comment on table agent_device_credentials is
  'Certificate/workload identities for Agents. Fingerprints are accepted only after trusted ingress mTLS verification; no arbitrary external certificate headers are trusted.';
