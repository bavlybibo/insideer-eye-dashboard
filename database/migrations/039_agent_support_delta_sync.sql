-- INSIDEER EYE P2.1 / Pass10 — Agent support delta synchronization
-- Adds a bounded, pointer-only change log for support-delta-v2. Canonical support
-- records remain in support_tickets/support_messages/remote_support_sessions.

create table if not exists agent_support_changes (
  sequence bigint generated always as identity primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  entity_kind text not null check (entity_kind in ('ticket','message','remote_support_session')),
  entity_id text not null,
  operation text not null check (operation in ('upsert','remove')),
  event_type text not null,
  occurred_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create table if not exists agent_support_change_heads (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  high_watermark bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, organization_id, environment_id, agent_id)
);

create index if not exists agent_support_changes_scope_agent_sequence_idx
  on agent_support_changes (tenant_id, organization_id, environment_id, agent_id, sequence);
create index if not exists agent_support_changes_expiry_idx
  on agent_support_changes (tenant_id, organization_id, environment_id, expires_at, sequence);

alter table agent_support_changes enable row level security;
alter table agent_support_changes force row level security;
create policy insideer_scope_policy on agent_support_changes
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

alter table agent_support_change_heads enable row level security;
alter table agent_support_change_heads force row level security;
create policy insideer_scope_policy on agent_support_change_heads
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

create or replace function insideer_emit_agent_support_change()
returns trigger
language plpgsql
as $$
declare
  v_tenant_id text; v_organization_id text; v_environment_id text; v_agent_id text;
  v_entity_kind text; v_entity_id text; v_operation text; v_event_type text; v_sequence bigint;
begin
  -- DELETE triggers do not have a NEW row. Resolve scope and identity from exactly
  -- the row image that exists instead of dereferencing an absent trigger record.
  if tg_op = 'DELETE' then
    v_tenant_id := old.tenant_id;
    v_organization_id := old.organization_id;
    v_environment_id := old.environment_id;
    v_agent_id := old.agent_id;
    v_entity_id := old.id;
    v_operation := 'remove';
  else
    v_tenant_id := new.tenant_id;
    v_organization_id := new.organization_id;
    v_environment_id := new.environment_id;
    v_agent_id := new.agent_id;
    v_entity_id := new.id;
    v_operation := 'upsert';
  end if;

  if tg_table_name = 'support_tickets' then
    v_entity_kind := 'ticket';
    v_event_type := case tg_op when 'INSERT' then 'ticket.created' when 'UPDATE' then 'ticket.updated' else 'ticket.deleted' end;
  elsif tg_table_name = 'support_messages' then
    v_entity_kind := 'message';
    v_event_type := case tg_op when 'INSERT' then 'message.created' when 'UPDATE' then 'message.updated' else 'message.deleted' end;
  elsif tg_table_name = 'remote_support_sessions' then
    v_entity_kind := 'remote_support_session';
    v_event_type := case tg_op when 'INSERT' then 'session.created' when 'UPDATE' then 'session.updated' else 'session.deleted' end;
  else
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  insert into agent_support_changes (
    tenant_id, organization_id, environment_id, agent_id,
    entity_kind, entity_id, operation, event_type
  ) values (
    v_tenant_id, v_organization_id, v_environment_id, v_agent_id,
    v_entity_kind, v_entity_id, v_operation, v_event_type
  ) returning sequence into v_sequence;

  insert into agent_support_change_heads (
    tenant_id, organization_id, environment_id, agent_id, high_watermark, updated_at
  ) values (
    v_tenant_id, v_organization_id, v_environment_id, v_agent_id, v_sequence, now()
  ) on conflict (tenant_id, organization_id, environment_id, agent_id)
    do update set high_watermark=greatest(agent_support_change_heads.high_watermark, excluded.high_watermark), updated_at=now();

  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

-- Cover inserts, updates and removals. The change log contains identifiers only.
drop trigger if exists agent_support_ticket_delta_event on support_tickets;
create trigger agent_support_ticket_delta_event after insert or update or delete on support_tickets
  for each row execute function insideer_emit_agent_support_change();

drop trigger if exists agent_support_message_delta_event on support_messages;
create trigger agent_support_message_delta_event after insert or update or delete on support_messages
  for each row execute function insideer_emit_agent_support_change();

drop trigger if exists agent_support_session_delta_event on remote_support_sessions;
create trigger agent_support_session_delta_event after insert or update or delete on remote_support_sessions
  for each row execute function insideer_emit_agent_support_change();

-- Bootstrap current canonical state. This prevents a newly upgraded control plane
-- from returning an empty incremental stream when support entities already exist.
insert into agent_support_changes (tenant_id,organization_id,environment_id,agent_id,entity_kind,entity_id,operation,event_type)
select tenant_id,organization_id,environment_id,agent_id,'ticket',id,'upsert','ticket.bootstrap'
from support_tickets;
insert into agent_support_changes (tenant_id,organization_id,environment_id,agent_id,entity_kind,entity_id,operation,event_type)
select tenant_id,organization_id,environment_id,agent_id,'message',id,'upsert','message.bootstrap'
from support_messages;
insert into agent_support_changes (tenant_id,organization_id,environment_id,agent_id,entity_kind,entity_id,operation,event_type)
select tenant_id,organization_id,environment_id,agent_id,'remote_support_session',id,'upsert','session.bootstrap'
from remote_support_sessions;

insert into agent_support_change_heads (tenant_id,organization_id,environment_id,agent_id,high_watermark,updated_at)
select tenant_id,organization_id,environment_id,agent_id,max(sequence),now()
from agent_support_changes
group by tenant_id,organization_id,environment_id,agent_id
on conflict (tenant_id,organization_id,environment_id,agent_id)
do update set high_watermark=greatest(agent_support_change_heads.high_watermark, excluded.high_watermark), updated_at=now();

-- Recreate the pre-existing Support workspace realtime trigger function with full
-- tenant + organization + environment lookup constraints. This closes an older
-- cross-scope ambiguity in receipt/audit/provider pointer resolution.
create or replace function insideer_emit_support_realtime_event()
returns trigger
language plpgsql
as $$
declare
  v_tenant_id text; v_organization_id text; v_environment_id text;
  v_event_type text; v_ticket_id text; v_session_id text; v_message_id text; v_source_id text;
begin
  if tg_table_name = 'support_tickets' then
    if tg_op = 'DELETE' then
      v_tenant_id := old.tenant_id; v_organization_id := old.organization_id; v_environment_id := old.environment_id;
      v_ticket_id := old.id; v_source_id := old.id; v_event_type := 'ticket.deleted';
    else
      v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
      v_ticket_id := new.id; v_source_id := new.id;
      v_event_type := case tg_op when 'INSERT' then 'ticket.created' else 'ticket.updated' end;
    end if;
  elsif tg_table_name = 'support_messages' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_ticket_id := new.ticket_id; v_message_id := new.id; v_source_id := new.id; v_event_type := 'message.created';
  elsif tg_table_name = 'support_message_receipts' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_message_id := new.message_id; v_source_id := new.id;
    select ticket_id into v_ticket_id from support_messages
      where tenant_id=new.tenant_id and organization_id=new.organization_id and environment_id=new.environment_id and id=new.message_id;
    v_event_type := 'message.receipt';
  elsif tg_table_name = 'remote_support_sessions' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_ticket_id := new.ticket_id; v_session_id := new.id; v_source_id := new.id;
    v_event_type := case tg_op when 'INSERT' then 'session.created' else 'session.updated' end;
  elsif tg_table_name = 'remote_support_audit_entries' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_session_id := new.session_id; v_source_id := new.id;
    select ticket_id into v_ticket_id from remote_support_sessions
      where tenant_id=new.tenant_id and organization_id=new.organization_id and environment_id=new.environment_id and id=new.session_id;
    v_event_type := 'session.audit';
  elsif tg_table_name = 'remote_support_provider_events' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_session_id := new.session_id; v_source_id := new.id;
    select ticket_id into v_ticket_id from remote_support_sessions
      where tenant_id=new.tenant_id and organization_id=new.organization_id and environment_id=new.environment_id and id=new.session_id;
    v_event_type := 'provider.event';
  elsif tg_table_name = 'support_internal_notes' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_ticket_id := new.ticket_id; v_source_id := new.id; v_event_type := 'note.created';
  elsif tg_table_name = 'support_ticket_history' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_ticket_id := new.ticket_id; v_source_id := new.id; v_event_type := 'ticket.history';
  else
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  insert into support_realtime_events (
    tenant_id, organization_id, environment_id, event_type,
    ticket_id, session_id, message_id, source_table, source_id
  ) values (
    v_tenant_id, v_organization_id, v_environment_id, v_event_type,
    v_ticket_id, v_session_id, v_message_id, tg_table_name, v_source_id
  );
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values ('agent_support_changes','environment','customer_operational','force_rls',true,'Bounded identifier-only change pointers for Agent support delta synchronization.',now()),
       ('agent_support_change_heads','environment','customer_operational','force_rls',true,'Durable per-Agent support-delta high watermark retained across change-log cleanup.',now())
on conflict(table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;

comment on table agent_support_changes is 'Identifier-only monotonic change pointers for support-delta-v2. Canonical employee support content remains in normalized support tables.';
comment on table agent_support_change_heads is 'Durable full-scope high watermark for support-delta-v2 cursor continuity after retained pointers expire.';
