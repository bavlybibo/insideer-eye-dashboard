-- A2D6-N1 SOURCE ONLY. Not executed/DB-qualified. Module disabled by default.
-- Existing target IAM principals/roles/memberships are reused, never seeded here.
-- No endpoint-Agent FK, credential, command or identity is reused.
create schema if not exists insideer_network;

create table insideer_network.sensor (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null check (length(sensor_id) between 8 and 200),
  provider text not null check (provider='independent_network_sensor'),
  principal_id text not null,
  sensor_version text not null,
  state text not null check (state in ('ACTIVE','DISABLED')),
  record jsonb not null check (jsonb_typeof(record)='object'),
  request_window_at timestamptz, request_count integer not null default 0 check (request_count>=0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (tenant_id,organization_id,environment_id,sensor_id),
  unique (tenant_id,organization_id,environment_id,sensor_id,principal_id),
  foreign key (tenant_id,principal_id) references iam_principals(tenant_id,id) on delete restrict
);

create table insideer_network.sensor_credential (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null, principal_id text not null, id text not null, key_id text not null,
  kind text not null check (kind in ('BOOTSTRAP','ACTIVE','ROTATION_PENDING')),
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  issued_at timestamptz not null, expires_at timestamptz not null,
  revoked_at timestamptz, consumed_at timestamptz,
  rotation_number integer not null check (rotation_number>=0),
  replaces_credential_id text, overlap_ends_at timestamptz,
  primary key (tenant_id,organization_id,environment_id,sensor_id,id),
  unique (tenant_id,organization_id,environment_id,sensor_id,key_id),
  foreign key (tenant_id,organization_id,environment_id,sensor_id,principal_id)
    references insideer_network.sensor(tenant_id,organization_id,environment_id,sensor_id,principal_id) on delete restrict,
  foreign key (tenant_id,organization_id,environment_id,sensor_id,replaces_credential_id)
    references insideer_network.sensor_credential(tenant_id,organization_id,environment_id,sensor_id,id) on delete restrict,
  check (expires_at>issued_at and expires_at<=issued_at+interval '90 days'),
  check (kind<>'BOOTSTRAP' or expires_at<=issued_at+interval '10 minutes'),
  check (kind<>'ROTATION_PENDING' or (replaces_credential_id is not null and overlap_ends_at is not null)),
  check (overlap_ends_at is null or (overlap_ends_at>issued_at and overlap_ends_at<=issued_at+interval '10 minutes'))
);

create table insideer_network.observation (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null, observation_id text not null,
  identity_version text not null check (identity_version='network-observation-v2'),
  source_epoch_id text not null, stream_kind text not null, source_record_identity text not null,
  source_record_sha256 text not null check (source_record_sha256 ~ '^[a-f0-9]{64}$'),
  original_observation_id text not null,
  record_type text not null check (record_type in ('flow','dns','tls','asset','detection','sensor_health','correlation')),
  source_class text not null check (source_class in ('NETWORK_SENSOR','CORRELATED')),
  observed_at timestamptz not null, received_at timestamptz not null,
  expires_at timestamptz not null check (expires_at>received_at and expires_at<=received_at+interval '365 days'),
  canonical_sha256 text not null check (canonical_sha256 ~ '^[a-f0-9]{64}$'),
  retained_bytes bigint not null check (retained_bytes between 1 and 131072),
  record_classes jsonb not null check (jsonb_typeof(record_classes)='array'),
  record jsonb not null check (jsonb_typeof(record)='object' and octet_length(record::text)<=131072),
  evidence_capsules jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence_capsules)='array' and jsonb_array_length(evidence_capsules)<=256),
  legal_hold boolean not null default false,
  primary key (tenant_id,organization_id,environment_id,sensor_id,observation_id),
  unique (tenant_id,organization_id,environment_id,sensor_id,identity_version,source_epoch_id,stream_kind,source_record_identity,source_record_sha256),
  foreign key (tenant_id,organization_id,environment_id,sensor_id)
    references insideer_network.sensor(tenant_id,organization_id,environment_id,sensor_id) on delete restrict
);
create index n1_observation_scope_time_idx on insideer_network.observation
  (tenant_id,organization_id,environment_id,observed_at desc,observation_id asc,sensor_id asc);
create index n1_observation_sensor_time_idx on insideer_network.observation
  (tenant_id,organization_id,environment_id,sensor_id,observed_at desc,observation_id asc);
create index n1_observation_original_identity_idx on insideer_network.observation
  (tenant_id,organization_id,environment_id,sensor_id,source_epoch_id,original_observation_id);
create index n1_observation_expiry_idx on insideer_network.observation
  (tenant_id,organization_id,environment_id,expires_at,observation_id) where not legal_hold;

create table insideer_network.asset_identifier (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null, asset_id text not null, observation_id text not null, identifier_kind text not null check (identifier_kind in ('ip','mac','hostname')),
  identifier_sha256 text not null check (identifier_sha256 ~ '^[a-f0-9]{64}$'),
  first_seen timestamptz not null, last_seen timestamptz not null check (last_seen>=first_seen),
  primary key (tenant_id,organization_id,environment_id,sensor_id,asset_id,identifier_kind,identifier_sha256),
  foreign key (tenant_id,organization_id,environment_id,sensor_id)
    references insideer_network.sensor(tenant_id,organization_id,environment_id,sensor_id) on delete restrict,
  foreign key (tenant_id,organization_id,environment_id,sensor_id,observation_id)
    references insideer_network.observation(tenant_id,organization_id,environment_id,sensor_id,observation_id) on delete cascade
);
create index n1_asset_identifier_time_idx on insideer_network.asset_identifier
  (tenant_id,organization_id,environment_id,identifier_sha256,last_seen desc);

create table insideer_network.asset_observation (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null, asset_id text not null, observation_id text not null,
  primary key (tenant_id,organization_id,environment_id,sensor_id,asset_id,observation_id),
  foreign key (tenant_id,organization_id,environment_id,sensor_id,observation_id)
    references insideer_network.observation(tenant_id,organization_id,environment_id,sensor_id,observation_id) on delete cascade
);

create table insideer_network.endpoint_correlation (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null, correlation_id text not null, observation_id text not null,
  network_observation_id text not null, state text not null check (state='correlated'),
  confidence integer not null check (confidence between 0 and 100),
  window_start timestamptz not null, window_end timestamptz not null,
  primary key (tenant_id,organization_id,environment_id,sensor_id,correlation_id),
  foreign key (tenant_id,organization_id,environment_id,sensor_id,observation_id)
    references insideer_network.observation(tenant_id,organization_id,environment_id,sensor_id,observation_id) on delete cascade,
  foreign key (tenant_id,organization_id,environment_id,sensor_id,network_observation_id)
    references insideer_network.observation(tenant_id,organization_id,environment_id,sensor_id,observation_id) on delete cascade,
  check (window_end>=window_start and window_end<=window_start+interval '1 day')
);
create index n1_correlation_source_window_idx on insideer_network.endpoint_correlation
  (tenant_id,organization_id,environment_id,sensor_id,network_observation_id,window_start,window_end);

create table insideer_network.ingestion_batch (
  tenant_id text not null, organization_id text not null, environment_id text not null,
  sensor_id text not null, batch_id text not null,
  immutable_sha256 text not null check (immutable_sha256 ~ '^[a-f0-9]{64}$'),
  credential_id text not null, received_at timestamptz not null, expires_at timestamptz not null,
  receipt jsonb not null check (jsonb_typeof(receipt)='object'),
  record_classes jsonb not null check (jsonb_typeof(record_classes)='array'),
  retained_bytes bigint not null check (retained_bytes between 1 and 262144),
  primary key (tenant_id,organization_id,environment_id,sensor_id,batch_id),
  foreign key (tenant_id,organization_id,environment_id,sensor_id,credential_id)
    references insideer_network.sensor_credential(tenant_id,organization_id,environment_id,sensor_id,id) on delete restrict,
  check (expires_at>received_at and expires_at<=received_at+interval '365 days')
);
create index n1_ingestion_batch_expiry_idx on insideer_network.ingestion_batch
  (tenant_id,organization_id,environment_id,expires_at,batch_id);

do $$
declare t text;
begin
  foreach t in array array['sensor','sensor_credential','observation','asset_identifier','asset_observation','endpoint_correlation','ingestion_batch'] loop
    execute format('alter table insideer_network.%I enable row level security',t);
    execute format('alter table insideer_network.%I force row level security',t);
    execute format('create policy n1_scope_policy on insideer_network.%I using (insideer_scope_matches(tenant_id,organization_id,environment_id)) with check (insideer_scope_matches(tenant_id,organization_id,environment_id))',t);
  end loop;
end $$;

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
select 'insideer_network.'||t,'environment','customer_operational','force_rls',true,
  'Independent Network metadata; exact tenant/organization/environment RLS; no endpoint identity authority.',now()
from unnest(array['sensor','sensor_credential','observation','asset_identifier','asset_observation','endpoint_correlation','ingestion_batch']) t
on conflict(table_name) do update set scope_class=excluded.scope_class,data_class=excluded.data_class,
  isolation_strategy=excluded.isolation_strategy,contains_customer_data=excluded.contains_customer_data,
  rationale=excluded.rationale,updated_at=excluded.updated_at;

-- Existing runtime only. No role creation, scheduler access or public access.
revoke all on schema insideer_network from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname='insideer_runtime') then
    grant usage on schema insideer_network to insideer_runtime;
    grant select,insert,update,delete on all tables in schema insideer_network to insideer_runtime;
    revoke update on insideer_network.observation,insideer_network.ingestion_batch from insideer_runtime;
  end if;
end $$;

-- Forward repair only after approved deployment: disable producer, retain scoped
-- evidence, fix under controlled migration. No destructive automatic down script.
-- FORCE RLS does not constrain superusers/BYPASSRLS: deployment must use the
-- existing restricted runtime role. This declaration is not live RLS proof.
