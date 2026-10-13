-- INSIDEER EYE IAM-B - additive core IAM persistence and shadow authorization.
-- Legacy iam_users.role/authz_version remains enforcing. Target authority is shadow-only.

create unique index if not exists iam_users_tenant_id_id_uq on iam_users (tenant_id, id);
create unique index if not exists api_service_accounts_tenant_id_id_uq on api_service_accounts (tenant_id, id);
create unique index if not exists iam_groups_tenant_id_id_uq on iam_groups (tenant_id, id);

create table if not exists iam_principals (
  id text primary key,
  tenant_id text not null,
  kind text not null check (kind in ('USER','SERVICE','BREAK_GLASS','SYSTEM')),
  state text not null check (state in ('ACTIVE','DISABLED','TOMBSTONED')),
  compatibility_user_id text,
  service_account_id text,
  authority_revision bigint not null default 1 check (authority_revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tombstoned_at timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, compatibility_user_id),
  unique (tenant_id, service_account_id),
  foreign key (tenant_id, compatibility_user_id) references iam_users(tenant_id, id) on delete restrict,
  foreign key (tenant_id, service_account_id) references api_service_accounts(tenant_id, id) on delete restrict,
  check ((kind = 'USER' and service_account_id is null)
      or (kind = 'BREAK_GLASS' and compatibility_user_id is not null and service_account_id is null)
      or (kind = 'SERVICE' and service_account_id is not null and compatibility_user_id is null)
      or (kind = 'SYSTEM' and compatibility_user_id is null and service_account_id is null))
);
create index if not exists iam_principals_tenant_state_idx
  on iam_principals (tenant_id, state, kind, updated_at desc);

create table if not exists iam_identity_providers (
  id text primary key,
  tenant_id text not null,
  provider_key text not null,
  kind text not null check (kind in ('OIDC','SCIM','LOCAL')),
  ownership text not null check (ownership in ('LOCAL','EXTERNAL')),
  state text not null check (state in ('ACTIVE','DISABLED')),
  issuer text,
  configuration_reference text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, provider_key),
  unique nulls not distinct (tenant_id, kind, issuer)
);

create table if not exists iam_identities (
  id text primary key,
  tenant_id text not null,
  principal_id text not null,
  provider_id text not null,
  kind text not null check (kind in ('OIDC','SCIM','LOCAL_BREAK_GLASS','ADMIN')),
  ownership text not null check (ownership in ('LOCAL','EXTERNAL')),
  state text not null check (state in ('ACTIVE','DISABLED','TOMBSTONED')),
  issuer text,
  subject text,
  external_id text,
  profile_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tombstoned_at timestamptz,
  unique (tenant_id, id),
  foreign key (tenant_id, principal_id) references iam_principals(tenant_id, id) on delete restrict,
  foreign key (tenant_id, provider_id) references iam_identity_providers(tenant_id, id) on delete restrict
);
create unique index if not exists iam_identities_oidc_subject_uq
  on iam_identities (tenant_id, provider_id, issuer, subject)
  where kind='OIDC' and issuer is not null and subject is not null;
create unique index if not exists iam_identities_external_uq
  on iam_identities (tenant_id, provider_id, external_id)
  where external_id is not null;

create table if not exists iam_memberships (
  id text primary key,
  tenant_id text not null,
  principal_id text not null,
  state text not null check (state in ('ACTIVE','SUSPENDED','REVOKED')),
  authority_revision bigint not null default 1 check (authority_revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  suspended_at timestamptz,
  revoked_at timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, principal_id),
  foreign key (tenant_id, principal_id) references iam_principals(tenant_id, id) on delete restrict
);

create table if not exists iam_membership_scopes (
  id text primary key,
  tenant_id text not null,
  membership_id text not null,
  scope_type text not null check (scope_type in ('ORGANIZATION','ENVIRONMENT')),
  organization_id text not null,
  environment_id text,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique nulls not distinct (tenant_id, membership_id, scope_type, organization_id, environment_id),
  foreign key (tenant_id, membership_id) references iam_memberships(tenant_id, id) on delete restrict,
  check ((scope_type='ORGANIZATION' and environment_id is null)
      or (scope_type='ENVIRONMENT' and environment_id is not null))
);
create index if not exists iam_membership_scopes_environment_idx
  on iam_membership_scopes (tenant_id, membership_id, organization_id, environment_id)
  where scope_type='ENVIRONMENT';

create table if not exists iam_roles (
  id text primary key,
  tenant_id text not null,
  role_key text not null,
  label text not null,
  kind text not null check (kind in ('BUILT_IN','CUSTOM')),
  state text not null check (state in ('ACTIVE','RETIRED')),
  assignable boolean not null default true,
  compatibility_legacy_role text check (compatibility_legacy_role is null or compatibility_legacy_role in ('super_admin','it_admin','soc_analyst','it_operator','employee')),
  catalog_version text not null,
  definition_hash text not null check (definition_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, role_key)
);

create table if not exists iam_permissions (
  tenant_id text not null,
  id text not null check (id ~ '^[a-z][a-z0-9_.]*$' and id not like '%*%'),
  domain text not null,
  description text not null,
  privileged boolean not null,
  allowed_scope_types jsonb not null,
  audit_required boolean not null,
  policy_required boolean not null,
  service_account_compatible boolean not null,
  catalog_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  check (id ~ '^[a-z][a-z0-9_.]*$' and position('*' in id)=0),
  check (jsonb_typeof(allowed_scope_types)='array' and jsonb_array_length(allowed_scope_types)>0)
);

create table if not exists iam_role_permissions (
  tenant_id text not null,
  role_id text not null,
  permission_id text not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, role_id, permission_id),
  foreign key (tenant_id, role_id) references iam_roles(tenant_id, id) on delete restrict,
  foreign key (tenant_id, permission_id) references iam_permissions(tenant_id, id) on delete restrict
);

create table if not exists iam_role_assignments (
  id text primary key,
  tenant_id text not null,
  subject_type text not null check (subject_type in ('PRINCIPAL','GROUP')),
  principal_id text,
  group_id text,
  role_id text not null,
  scope_type text not null check (scope_type in ('TENANT','ORGANIZATION','ENVIRONMENT')),
  organization_id text,
  environment_id text,
  assignment_type text not null default 'ACTIVE' check (assignment_type='ACTIVE'),
  created_by_principal_id text,
  reason text not null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  version bigint not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, principal_id) references iam_principals(tenant_id, id) on delete restrict,
  foreign key (tenant_id, role_id) references iam_roles(tenant_id, id) on delete restrict,
  foreign key (tenant_id, group_id) references iam_groups(tenant_id, id) on delete restrict,
  foreign key (tenant_id, created_by_principal_id) references iam_principals(tenant_id, id) on delete restrict,
  check ((subject_type='PRINCIPAL' and principal_id is not null and group_id is null)
      or (subject_type='GROUP' and group_id is not null and principal_id is null)),
  check ((scope_type='TENANT' and organization_id is null and environment_id is null)
      or (scope_type='ORGANIZATION' and organization_id is not null and environment_id is null)
      or (scope_type='ENVIRONMENT' and organization_id is not null and environment_id is not null)),
  check (expires_at is null or expires_at > starts_at)
);
create index if not exists iam_role_assignments_principal_lookup_idx
  on iam_role_assignments (tenant_id, principal_id, organization_id, environment_id, starts_at, expires_at)
  where subject_type='PRINCIPAL';
create index if not exists iam_role_assignments_group_lookup_idx
  on iam_role_assignments (tenant_id, group_id, organization_id, environment_id, starts_at, expires_at)
  where subject_type='GROUP';

create table if not exists iam_authorization_decisions (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  principal_id text,
  principal_kind text not null check (principal_kind in ('USER','SERVICE','BREAK_GLASS','SYSTEM','UNKNOWN')),
  permission_id text not null,
  legacy_effect text not null check (legacy_effect in ('ALLOW','DENY')),
  target_effect text not null check (target_effect in ('ALLOW','DENY')),
  reason_code text not null,
  scope_hash text not null check (scope_hash ~ '^[a-f0-9]{64}$'),
  authority_revision bigint,
  catalog_version text not null,
  correlation_id text not null,
  operation_kind text not null check (operation_kind in ('READ','MUTATION','PRIVILEGED')),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists iam_authorization_decisions_scope_time_idx
  on iam_authorization_decisions (tenant_id, organization_id, environment_id, occurred_at desc);
create index if not exists iam_authorization_decisions_mismatch_idx
  on iam_authorization_decisions (tenant_id, legacy_effect, target_effect, occurred_at desc)
  where legacy_effect<>target_effect;

alter table iam_groups add column if not exists source text not null default 'SCIM';
alter table iam_groups add column if not exists ownership text not null default 'EXTERNAL';
alter table iam_groups add column if not exists state text not null default 'ACTIVE';
alter table iam_groups add column if not exists provider_id text;
alter table iam_groups add column if not exists authority_revision bigint not null default 1;
alter table iam_groups add column if not exists tombstoned_at timestamptz;

alter table iam_group_memberships add column if not exists source text not null default 'SCIM';
alter table iam_group_memberships add column if not exists ownership text not null default 'EXTERNAL';
alter table iam_group_memberships add column if not exists version bigint not null default 1;

alter table auth_sessions add column if not exists principal_id text;
alter table auth_sessions add column if not exists membership_id text;
alter table auth_sessions add column if not exists target_authority_revision bigint;
alter table auth_sessions add column if not exists target_authority_stale_at timestamptz;
alter table auth_sessions add column if not exists target_authority_stale_reason text;
create index if not exists auth_sessions_target_authority_idx
  on auth_sessions (tenant_id, principal_id, membership_id, target_authority_revision)
  where revoked_at is null;

alter table api_service_accounts add column if not exists principal_id text;

DO $$
BEGIN
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_groups_source_check') THEN
    alter table iam_groups add constraint iam_groups_source_check check (source in ('LOCAL','OIDC_CLAIM','SCIM'));
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_groups_ownership_check') THEN
    alter table iam_groups add constraint iam_groups_ownership_check check (ownership in ('LOCAL','EXTERNAL'));
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_groups_state_check') THEN
    alter table iam_groups add constraint iam_groups_state_check check (state in ('ACTIVE','DISABLED','TOMBSTONED'));
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_group_memberships_source_check') THEN
    alter table iam_group_memberships add constraint iam_group_memberships_source_check check (source in ('LOCAL','OIDC_CLAIM','SCIM'));
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_group_memberships_ownership_check') THEN
    alter table iam_group_memberships add constraint iam_group_memberships_ownership_check check (ownership in ('LOCAL','EXTERNAL'));
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='auth_sessions_iam_b_principal_fk') THEN
    alter table auth_sessions add constraint auth_sessions_iam_b_principal_fk foreign key (tenant_id,principal_id) references iam_principals(tenant_id,id) on delete restrict;
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='auth_sessions_iam_b_membership_fk') THEN
    alter table auth_sessions add constraint auth_sessions_iam_b_membership_fk foreign key (tenant_id,membership_id) references iam_memberships(tenant_id,id) on delete restrict;
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='api_service_accounts_iam_b_principal_fk') THEN
    alter table api_service_accounts add constraint api_service_accounts_iam_b_principal_fk foreign key (tenant_id,principal_id) references iam_principals(tenant_id,id) on delete restrict;
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_groups_iam_b_provider_fk') THEN
    alter table iam_groups add constraint iam_groups_iam_b_provider_fk foreign key (tenant_id,provider_id) references iam_identity_providers(tenant_id,id) on delete restrict;
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_group_memberships_iam_b_group_fk') THEN
    alter table iam_group_memberships add constraint iam_group_memberships_iam_b_group_fk foreign key (tenant_id,group_id) references iam_groups(tenant_id,id) on delete restrict;
  END IF;
  IF NOT EXISTS (select 1 from pg_constraint where conname='iam_group_memberships_iam_b_user_fk') THEN
    alter table iam_group_memberships add constraint iam_group_memberships_iam_b_user_fk foreign key (tenant_id,user_id) references iam_users(tenant_id,id) on delete restrict;
  END IF;
END $$;

create or replace function iam_b_invalidate_principal(
  target_principal_id text,
  bump_principal boolean,
  invalidation_reason text
) returns void language plpgsql as $$
begin
  if bump_principal then
    update iam_principals
    set authority_revision=authority_revision+1, updated_at=now()
    where id=target_principal_id;
  end if;
  update iam_memberships
  set authority_revision=authority_revision+1, updated_at=now()
  where principal_id=target_principal_id;
  update auth_sessions
  set target_authority_stale_at=coalesce(target_authority_stale_at, now()),
      target_authority_stale_reason=coalesce(target_authority_stale_reason, invalidation_reason)
  where principal_id=target_principal_id and revoked_at is null;
end $$;

create or replace function iam_b_membership_scope_invalidate() returns trigger language plpgsql as $$
declare target_membership_id text; target_principal_id text;
begin
  if TG_OP='DELETE' then target_membership_id := OLD.membership_id; else target_membership_id := NEW.membership_id; end if;
  select principal_id into target_principal_id from iam_memberships where id=target_membership_id;
  if target_principal_id is not null then perform iam_b_invalidate_principal(target_principal_id, true, 'membership_scope_changed'); end if;
  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;

create or replace function iam_b_assignment_invalidate() returns trigger language plpgsql as $$
declare assignment_record record; member record;
begin
  if TG_OP='DELETE' then assignment_record := OLD; else assignment_record := NEW; end if;
  if assignment_record.subject_type='PRINCIPAL' then
    perform iam_b_invalidate_principal(assignment_record.principal_id, true, 'role_assignment_changed');
  else
    for member in
      select p.id from iam_group_memberships gm
      join iam_principals p on p.tenant_id=gm.tenant_id and p.compatibility_user_id=gm.user_id
      where gm.tenant_id=assignment_record.tenant_id and gm.group_id=assignment_record.group_id
    loop
      perform iam_b_invalidate_principal(member.id, true, 'group_role_assignment_changed');
    end loop;
  end if;
  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;

create or replace function iam_b_group_membership_invalidate() returns trigger language plpgsql as $$
declare membership_record record; target_principal_id text;
begin
  if TG_OP='DELETE' then membership_record := OLD; else membership_record := NEW; end if;
  select id into target_principal_id from iam_principals
  where tenant_id=membership_record.tenant_id and compatibility_user_id=membership_record.user_id;
  if target_principal_id is not null then perform iam_b_invalidate_principal(target_principal_id, true, 'group_membership_changed'); end if;
  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;

create or replace function iam_b_role_permission_invalidate() returns trigger language plpgsql as $$
declare permission_record record; affected record;
begin
  if TG_OP='DELETE' then permission_record := OLD; else permission_record := NEW; end if;
  for affected in
    select distinct p.id
    from iam_role_assignments a
    join iam_principals p on p.tenant_id=a.tenant_id and p.id=a.principal_id
    where a.tenant_id=permission_record.tenant_id and a.role_id=permission_record.role_id and a.subject_type='PRINCIPAL'
    union
    select distinct p.id
    from iam_role_assignments a
    join iam_group_memberships gm on gm.tenant_id=a.tenant_id and gm.group_id=a.group_id
    join iam_principals p on p.tenant_id=gm.tenant_id and p.compatibility_user_id=gm.user_id
    where a.tenant_id=permission_record.tenant_id and a.role_id=permission_record.role_id and a.subject_type='GROUP'
  loop
    perform iam_b_invalidate_principal(affected.id, true, 'role_permission_changed');
  end loop;
  if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;

create or replace function iam_b_principal_state_invalidate() returns trigger language plpgsql as $$
begin
  if OLD.state is distinct from NEW.state then
    NEW.authority_revision := OLD.authority_revision+1;
    NEW.updated_at := now();
  end if;
  return NEW;
end $$;

create or replace function iam_b_principal_state_propagate() returns trigger language plpgsql as $$
begin
  if OLD.state is distinct from NEW.state then perform iam_b_invalidate_principal(NEW.id, false, 'principal_state_changed'); end if;
  return NEW;
end $$;

create or replace function iam_b_membership_state_invalidate() returns trigger language plpgsql as $$
begin
  if OLD.state is distinct from NEW.state then perform iam_b_invalidate_principal(NEW.principal_id, true, 'membership_state_changed'); end if;
  return NEW;
end $$;

create or replace function iam_b_group_state_invalidate() returns trigger language plpgsql as $$
declare member record;
begin
  if OLD.state is distinct from NEW.state or OLD.source is distinct from NEW.source or OLD.ownership is distinct from NEW.ownership then
    NEW.authority_revision := OLD.authority_revision+1;
    for member in
      select p.id from iam_group_memberships gm
      join iam_principals p on p.tenant_id=gm.tenant_id and p.compatibility_user_id=gm.user_id
      where gm.tenant_id=NEW.tenant_id and gm.group_id=NEW.id
    loop
      perform iam_b_invalidate_principal(member.id, true, 'group_authority_changed');
    end loop;
  end if;
  return NEW;
end $$;

create or replace function iam_b_legacy_user_state_sync() returns trigger language plpgsql as $$
begin
  if OLD.active is distinct from NEW.active then
    update iam_principals set state=case when NEW.active then 'ACTIVE' else 'DISABLED' end where compatibility_user_id=NEW.id;
    update iam_memberships
    set state=case when NEW.active then 'ACTIVE' else 'SUSPENDED' end,
        suspended_at=case when NEW.active then null else now() end,
        updated_at=now()
    where principal_id in (select id from iam_principals where compatibility_user_id=NEW.id);
  end if;
  return NEW;
end $$;

create or replace function iam_b_identity_kind_guard() returns trigger language plpgsql as $$
declare target_kind text;
begin
  select kind into target_kind from iam_principals where tenant_id=NEW.tenant_id and id=NEW.principal_id;
  if target_kind is null then raise exception 'IAM-B identity principal is unavailable'; end if;
  if NEW.kind in ('OIDC','SCIM') and target_kind <> 'USER' then
    raise exception 'External identities may bind only USER principals';
  end if;
  if NEW.kind='LOCAL_BREAK_GLASS' and target_kind <> 'BREAK_GLASS' then
    raise exception 'LOCAL_BREAK_GLASS identity requires a BREAK_GLASS principal';
  end if;
  if target_kind='BREAK_GLASS' and NEW.kind <> 'LOCAL_BREAK_GLASS' then
    raise exception 'BREAK_GLASS principals reject external identity links';
  end if;
  return NEW;
end $$;

create or replace function iam_b_group_member_guard() returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from iam_users
    where tenant_id=NEW.tenant_id and id=NEW.user_id and source='local_break_glass'
  ) then
    raise exception 'BREAK_GLASS principals reject group membership';
  end if;
  return NEW;
end $$;

create or replace function iam_b_service_account_state_sync() returns trigger language plpgsql as $$
begin
  if OLD.state is distinct from NEW.state then
    update iam_principals
    set state=case when NEW.state='active' then 'ACTIVE' else 'DISABLED' end
    where tenant_id=NEW.tenant_id and service_account_id=NEW.id;
  end if;
  return NEW;
end $$;

create or replace function iam_b_identity_authority_invalidate() returns trigger language plpgsql as $$
begin
  if TG_OP='DELETE' then
    perform iam_b_invalidate_principal(OLD.principal_id, true, 'identity_mapping_changed');
    return OLD;
  end if;
  if TG_OP='INSERT' then
    perform iam_b_invalidate_principal(NEW.principal_id, true, 'identity_mapping_changed');
    return NEW;
  end if;
  if OLD.principal_id is distinct from NEW.principal_id
      or OLD.provider_id is distinct from NEW.provider_id
      or OLD.issuer is distinct from NEW.issuer
      or OLD.subject is distinct from NEW.subject
      or OLD.external_id is distinct from NEW.external_id
      or OLD.state is distinct from NEW.state then
    perform iam_b_invalidate_principal(OLD.principal_id, true, 'identity_mapping_changed');
    if OLD.principal_id is distinct from NEW.principal_id then
      perform iam_b_invalidate_principal(NEW.principal_id, true, 'identity_mapping_changed');
    end if;
  end if;
  return NEW;
end $$;

create or replace function iam_b_identity_provider_invalidate() returns trigger language plpgsql as $$
declare affected record;
begin
  if OLD.state is distinct from NEW.state or OLD.issuer is distinct from NEW.issuer then
    for affected in select distinct principal_id from iam_identities where tenant_id=NEW.tenant_id and provider_id=NEW.id loop
      perform iam_b_invalidate_principal(affected.principal_id, true, 'identity_provider_changed');
    end loop;
  end if;
  return NEW;
end $$;

create or replace function iam_b_external_group_identity_guard() returns trigger language plpgsql as $$
begin
  if OLD.ownership='EXTERNAL' and (
    OLD.external_id is distinct from NEW.external_id
    or (OLD.provider_id is not null and OLD.provider_id is distinct from NEW.provider_id)
    or OLD.tenant_id is distinct from NEW.tenant_id
  ) then
    raise exception 'Externally-owned group identity is immutable';
  end if;
  return NEW;
end $$;

DO $$
BEGIN
  IF EXISTS (
    select 1 from iam_group_memberships gm
    join iam_users u on u.tenant_id=gm.tenant_id and u.id=gm.user_id
    where u.source='local_break_glass'
  ) THEN
    RAISE EXCEPTION 'IAM-B migration blocked: BREAK_GLASS user has group membership';
  END IF;
END $$;

drop trigger if exists iam_b_membership_scope_invalidate_trg on iam_membership_scopes;
create trigger iam_b_membership_scope_invalidate_trg after insert or update or delete on iam_membership_scopes
  for each row execute function iam_b_membership_scope_invalidate();
drop trigger if exists iam_b_assignment_invalidate_trg on iam_role_assignments;
create trigger iam_b_assignment_invalidate_trg after insert or update or delete on iam_role_assignments
  for each row execute function iam_b_assignment_invalidate();
drop trigger if exists iam_b_group_membership_invalidate_trg on iam_group_memberships;
create trigger iam_b_group_membership_invalidate_trg after insert or update or delete on iam_group_memberships
  for each row execute function iam_b_group_membership_invalidate();
drop trigger if exists iam_b_role_permission_invalidate_trg on iam_role_permissions;
create trigger iam_b_role_permission_invalidate_trg after insert or update or delete on iam_role_permissions
  for each row execute function iam_b_role_permission_invalidate();
drop trigger if exists iam_b_principal_state_invalidate_trg on iam_principals;
create trigger iam_b_principal_state_invalidate_trg before update of state on iam_principals
  for each row execute function iam_b_principal_state_invalidate();
drop trigger if exists iam_b_principal_state_propagate_trg on iam_principals;
create trigger iam_b_principal_state_propagate_trg after update of state on iam_principals
  for each row execute function iam_b_principal_state_propagate();
drop trigger if exists iam_b_membership_state_invalidate_trg on iam_memberships;
create trigger iam_b_membership_state_invalidate_trg after update of state on iam_memberships
  for each row execute function iam_b_membership_state_invalidate();
drop trigger if exists iam_b_group_state_invalidate_trg on iam_groups;
create trigger iam_b_group_state_invalidate_trg before update of state, source, ownership on iam_groups
  for each row execute function iam_b_group_state_invalidate();
drop trigger if exists iam_b_legacy_user_state_sync_trg on iam_users;
create trigger iam_b_legacy_user_state_sync_trg after update of active on iam_users
  for each row execute function iam_b_legacy_user_state_sync();
drop trigger if exists iam_b_identity_kind_guard_trg on iam_identities;
create trigger iam_b_identity_kind_guard_trg before insert or update of principal_id,kind on iam_identities
  for each row execute function iam_b_identity_kind_guard();
drop trigger if exists iam_b_group_member_guard_trg on iam_group_memberships;
create trigger iam_b_group_member_guard_trg before insert or update of user_id on iam_group_memberships
  for each row execute function iam_b_group_member_guard();
drop trigger if exists iam_b_service_account_state_sync_trg on api_service_accounts;
create trigger iam_b_service_account_state_sync_trg after update of state on api_service_accounts
  for each row execute function iam_b_service_account_state_sync();
drop trigger if exists iam_b_identity_authority_invalidate_trg on iam_identities;
create trigger iam_b_identity_authority_invalidate_trg after insert or update or delete on iam_identities
  for each row execute function iam_b_identity_authority_invalidate();
drop trigger if exists iam_b_identity_provider_invalidate_trg on iam_identity_providers;
create trigger iam_b_identity_provider_invalidate_trg after update of state,issuer on iam_identity_providers
  for each row execute function iam_b_identity_provider_invalidate();
drop trigger if exists iam_b_external_group_identity_guard_trg on iam_groups;
create trigger iam_b_external_group_identity_guard_trg before update of external_id,provider_id,tenant_id on iam_groups
  for each row execute function iam_b_external_group_identity_guard();

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values
  ('iam_principals','tenant','iam_authority','force_rls',true,'Tenant-scoped actors with target authority revision and compatibility references.',now()),
  ('iam_identity_providers','tenant','iam_identity_configuration','force_rls',true,'Secret-free identity-provider boundary and configuration reference.',now()),
  ('iam_identities','tenant','iam_identity','force_rls',true,'Authentication and provisioning identities separated from authority.',now()),
  ('iam_memberships','tenant','iam_authority','force_rls',true,'Explicit tenant membership and target authority revision.',now()),
  ('iam_membership_scopes','tenant','iam_authority','force_rls',true,'Exact organization and environment reach for a membership.',now()),
  ('iam_roles','tenant','iam_authority','force_rls',true,'Stable flat built-in or custom role definitions.',now()),
  ('iam_permissions','tenant','iam_authority_catalog','force_rls',true,'Tenant-seeded immutable permission catalog metadata.',now()),
  ('iam_role_permissions','tenant','iam_authority','force_rls',true,'Exact role-to-permission relations without wildcard or inheritance.',now()),
  ('iam_role_assignments','tenant','iam_authority','force_rls',true,'Scoped active principal or group role assignments.',now()),
  ('iam_authorization_decisions','environment','security_audit','force_rls',true,'Redacted legacy-target shadow decisions and privileged decision receipts.',now())
on conflict(table_name) do update set
  scope_class=excluded.scope_class,
  data_class=excluded.data_class,
  isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,
  rationale=excluded.rationale,
  updated_at=excluded.updated_at;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'iam_principals','iam_identity_providers','iam_identities','iam_memberships',
    'iam_roles','iam_permissions','iam_role_permissions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS insideer_scope_policy ON %I', table_name);
    EXECUTE format(
      'CREATE POLICY insideer_scope_policy ON %I USING (tenant_id=nullif(current_setting(''app.tenant_id'',true),'''')) WITH CHECK (tenant_id=nullif(current_setting(''app.tenant_id'',true),''''))',
      table_name
    );
  END LOOP;
END $$;

alter table iam_membership_scopes enable row level security;
alter table iam_membership_scopes force row level security;
drop policy if exists insideer_scope_policy on iam_membership_scopes;
create policy insideer_scope_policy on iam_membership_scopes
  using (
    tenant_id=nullif(current_setting('app.tenant_id',true),'')
    and organization_id=nullif(current_setting('app.organization_id',true),'')
    and (scope_type='ORGANIZATION' or environment_id=nullif(current_setting('app.environment_id',true),''))
  )
  with check (
    tenant_id=nullif(current_setting('app.tenant_id',true),'')
    and organization_id=nullif(current_setting('app.organization_id',true),'')
    and (scope_type='ORGANIZATION' or environment_id=nullif(current_setting('app.environment_id',true),''))
  );

alter table iam_role_assignments enable row level security;
alter table iam_role_assignments force row level security;
drop policy if exists insideer_scope_policy on iam_role_assignments;
create policy insideer_scope_policy on iam_role_assignments
  using (
    tenant_id=nullif(current_setting('app.tenant_id',true),'')
    and (
      scope_type='TENANT'
      or (
        organization_id=nullif(current_setting('app.organization_id',true),'')
        and (scope_type='ORGANIZATION' or environment_id=nullif(current_setting('app.environment_id',true),''))
      )
    )
  )
  with check (
    tenant_id=nullif(current_setting('app.tenant_id',true),'')
    and (
      scope_type='TENANT'
      or (
        organization_id=nullif(current_setting('app.organization_id',true),'')
        and (scope_type='ORGANIZATION' or environment_id=nullif(current_setting('app.environment_id',true),''))
      )
    )
  );

alter table iam_authorization_decisions enable row level security;
alter table iam_authorization_decisions force row level security;
drop policy if exists insideer_scope_policy on iam_authorization_decisions;
create policy insideer_scope_policy on iam_authorization_decisions
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

DO $$
BEGIN
  IF EXISTS (select 1 from pg_roles where rolname='insideer_runtime') THEN
    revoke update, delete on table iam_authorization_decisions from insideer_runtime;
  END IF;
END $$;

comment on table iam_principals is 'IAM-B tenant-scoped authority holders. Endpoint-observed identities are never inserted here.';
comment on table iam_identities is 'Authentication/provisioning identity facts. Identity existence grants no membership, role, or permission.';
comment on table iam_role_assignments is 'IAM-B flat, explicit, scoped ACTIVE assignments. ELIGIBLE and role inheritance are unsupported.';
comment on table iam_authorization_decisions is 'Redacted IAM-B shadow comparison and privileged decision receipts; no claims, tokens, request bodies, or evidence payloads.';
comment on column auth_sessions.target_authority_revision is 'Shadow target membership authority revision; legacy authz_version remains enforcing in IAM-B.';
