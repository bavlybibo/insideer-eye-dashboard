-- Qualification closure pass 2: complete scoped provider credential lifecycle and auditability.
-- Multiple credentials per provider are required to support explicit, time-bounded rotation overlap.

alter table remediation_provider_identities
  add column if not exists expires_at timestamptz,
  add column if not exists grace_until timestamptz,
  add column if not exists rotated_from_credential_id text,
  add column if not exists description text;

-- 036 used provider_id as the primary key, which prevented a safe A -> B overlap window.
alter table remediation_provider_identities
  drop constraint if exists remediation_provider_identities_pkey;

-- credential_id is already unique in 036; make it the durable row identity.
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='remediation_provider_identities'::regclass
      and contype='p'
  ) then
    alter table remediation_provider_identities
      add primary key (credential_id);
  end if;
end $$;

-- Give migrated 036 credentials a bounded transition lifetime rather than leaving immortal credentials.
update remediation_provider_identities
set expires_at = now() + interval '30 days',
    description = coalesce(description, 'Migrated during qualification closure pass 2; rotate before transition expiry.')
where expires_at is null and revoked_at is null;

create index if not exists remediation_provider_identities_provider_idx
  on remediation_provider_identities(provider_id, created_at desc);
create index if not exists remediation_provider_identities_active_idx
  on remediation_provider_identities(tenant_id, provider_id, created_at desc)
  where revoked_at is null;

create table if not exists remediation_provider_identity_events (
  event_id text primary key,
  provider_id text not null,
  credential_id text,
  tenant_id text not null,
  organization_id text,
  environment_id text,
  actor_id text not null,
  action text not null check (action in ('issued','rotated','revoked','authenticated','authentication_rejected','claim','receipt')),
  capability text,
  work_item_id text,
  result text not null check (result in ('success','denied','failed')),
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists remediation_provider_identity_events_lookup_idx
  on remediation_provider_identity_events(tenant_id, provider_id, occurred_at desc);

alter table remediation_provider_identities enable row level security;
alter table remediation_provider_identities force row level security;
drop policy if exists remediation_provider_identity_scope on remediation_provider_identities;
create policy remediation_provider_identity_scope on remediation_provider_identities
  using (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')
    and (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), ''))
    and (environment_id is null or environment_id = nullif(current_setting('app.environment_id', true), ''))
  )
  with check (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')
    and (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), ''))
    and (environment_id is null or environment_id = nullif(current_setting('app.environment_id', true), ''))
  );

alter table remediation_provider_identity_events enable row level security;
alter table remediation_provider_identity_events force row level security;
drop policy if exists remediation_provider_identity_event_scope on remediation_provider_identity_events;
create policy remediation_provider_identity_event_scope on remediation_provider_identity_events
  using (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')
    and (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), ''))
    and (environment_id is null or environment_id = nullif(current_setting('app.environment_id', true), ''))
  )
  with check (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')
    and (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), ''))
    and (environment_id is null or environment_id = nullif(current_setting('app.environment_id', true), ''))
  );

revoke all on remediation_provider_identity_events from public;

do $$ begin
  if exists (select 1 from pg_roles where rolname='insideer_runtime') then
    revoke all on remediation_provider_identities from insideer_runtime;
    revoke all on remediation_provider_identity_events from insideer_runtime;
  end if;
end $$;

comment on column remediation_provider_identities.expires_at is
  'Database-authoritative credential expiry. Null is accepted only for migrated legacy rows and should be eliminated operationally.';
comment on column remediation_provider_identities.grace_until is
  'When a credential is rotated, the old credential is accepted only until this explicit overlap deadline.';
comment on table remediation_provider_identity_events is
  'Append-only attribution log for provider credential lifecycle and workload use. Raw credentials are never stored.';
