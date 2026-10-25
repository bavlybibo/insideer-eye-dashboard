-- INSIDEER EYE 0.63.3 R4 — Support realtime event stream
-- Durable, tenant-scoped replay pointers for the Support workspace. This table is not
-- the canonical audit/message store; it carries identifiers only and expires after 7 days.

create table if not exists support_realtime_events (
  sequence bigint generated always as identity primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  event_type text not null check (event_type in (
    'ticket.created','ticket.updated','ticket.deleted',
    'message.created','message.updated','message.receipt',
    'session.created','session.updated','session.audit','provider.event'
  )),
  ticket_id text,
  session_id text,
  message_id text,
  source_table text not null,
  source_id text,
  occurred_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create index if not exists support_realtime_events_scope_sequence_idx
  on support_realtime_events (tenant_id, organization_id, environment_id, sequence);
create index if not exists support_realtime_events_expiry_idx
  on support_realtime_events (expires_at);

alter table support_realtime_events enable row level security;
alter table support_realtime_events force row level security;
create policy insideer_scope_policy on support_realtime_events
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

create or replace function insideer_emit_support_realtime_event()
returns trigger
language plpgsql
as $$
declare
  v_tenant_id text;
  v_organization_id text;
  v_environment_id text;
  v_event_type text;
  v_ticket_id text;
  v_session_id text;
  v_message_id text;
  v_source_id text;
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
    select ticket_id into v_ticket_id from support_messages where id = new.message_id;
    v_event_type := 'message.receipt';
  elsif tg_table_name = 'remote_support_sessions' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_ticket_id := new.ticket_id; v_session_id := new.id; v_source_id := new.id;
    v_event_type := case tg_op when 'INSERT' then 'session.created' else 'session.updated' end;
  elsif tg_table_name = 'remote_support_audit_entries' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_session_id := new.session_id; v_source_id := new.id;
    select ticket_id into v_ticket_id from remote_support_sessions where id = new.session_id;
    v_event_type := 'session.audit';
  elsif tg_table_name = 'remote_support_provider_events' then
    v_tenant_id := new.tenant_id; v_organization_id := new.organization_id; v_environment_id := new.environment_id;
    v_session_id := new.session_id; v_source_id := new.id;
    select ticket_id into v_ticket_id from remote_support_sessions where id = new.session_id;
    v_event_type := 'provider.event';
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

drop trigger if exists support_ticket_realtime_event on support_tickets;
create trigger support_ticket_realtime_event after insert or update or delete on support_tickets
  for each row execute function insideer_emit_support_realtime_event();

drop trigger if exists support_message_realtime_event on support_messages;
create trigger support_message_realtime_event after insert on support_messages
  for each row execute function insideer_emit_support_realtime_event();

drop trigger if exists support_receipt_realtime_event on support_message_receipts;
create trigger support_receipt_realtime_event after insert or update on support_message_receipts
  for each row execute function insideer_emit_support_realtime_event();

drop trigger if exists remote_support_session_realtime_event on remote_support_sessions;
create trigger remote_support_session_realtime_event after insert on remote_support_sessions
  for each row execute function insideer_emit_support_realtime_event();

drop trigger if exists remote_support_session_update_realtime_event on remote_support_sessions;
create trigger remote_support_session_update_realtime_event after update on remote_support_sessions
  for each row when (
    old.state is distinct from new.state or
    old.access_level is distinct from new.access_level or
    old.pending_request is distinct from new.pending_request or
    old.provider_state is distinct from new.provider_state or
    old.elevation_expires_at is distinct from new.elevation_expires_at
  ) execute function insideer_emit_support_realtime_event();

drop trigger if exists remote_support_audit_realtime_event on remote_support_audit_entries;
create trigger remote_support_audit_realtime_event after insert on remote_support_audit_entries
  for each row execute function insideer_emit_support_realtime_event();

drop trigger if exists remote_support_provider_realtime_event on remote_support_provider_events;
create trigger remote_support_provider_realtime_event after insert or update on remote_support_provider_events
  for each row when (new.kind = 'it_action') execute function insideer_emit_support_realtime_event();

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values (
  'support_realtime_events','environment','customer_operational','force_rls',true,
  'Seven-day durable replay pointers for tenant-scoped Support SSE. Message bodies, frames and credentials are never copied into this stream.',now()
)
on conflict(table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;

comment on table support_realtime_events is
  'Non-authoritative seven-day Support replay log. Stores scoped entity identifiers only; canonical messages, session audit and provider truth stay in their governed tables.';
