-- INSIDEER EYE 0.63.3 R7 — Professional Support service desk model
-- Adds normalized assignment, SLA, resolution and internal-only collaboration history.
-- Internal notes are never part of Agent support sync and are protected by FORCE RLS.

alter table support_tickets drop constraint if exists support_tickets_state_check;
alter table support_tickets add constraint support_tickets_state_check check (
  state in ('open','triaged','assigned','in_progress','waiting_on_employee','waiting_on_it','resolved','closed')
);

alter table support_tickets
  add column if not exists assigned_team text,
  add column if not exists assignee_iam_user_id text references iam_users(id) on delete set null,
  add column if not exists first_response_due_at timestamptz,
  add column if not exists resolution_due_at timestamptz,
  add column if not exists first_responded_at timestamptz,
  add column if not exists resolved_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists sla_paused_at timestamptz,
  add column if not exists sla_paused_seconds integer not null default 0,
  add column if not exists resolution_code text,
  add column if not exists resolution_summary text,
  add column if not exists reopen_count integer not null default 0,
  add column if not exists reopened_at timestamptz,
  add column if not exists escalated_at timestamptz,
  add column if not exists escalation_reason text;

update support_tickets set
  assigned_team = coalesce(assigned_team, case when lower(owner) like '%security%' then 'security_operations' else 'it_service_desk' end),
  first_response_due_at = coalesce(first_response_due_at, created_at + case priority
    when 'urgent' then interval '15 minutes'
    when 'high' then interval '30 minutes'
    when 'normal' then interval '4 hours'
    else interval '8 hours' end),
  resolution_due_at = coalesce(resolution_due_at, created_at + case priority
    when 'urgent' then interval '4 hours'
    when 'high' then interval '8 hours'
    when 'normal' then interval '2 days'
    else interval '5 days' end),
  resolved_at = case when state='resolved' then coalesce(resolved_at, updated_at) else resolved_at end,
  closed_at = case when state='closed' then coalesce(closed_at, updated_at) else closed_at end,
  sla_paused_at = case when state in ('resolved','closed') then coalesce(sla_paused_at, updated_at) else sla_paused_at end;

alter table support_tickets
  alter column assigned_team set not null,
  alter column first_response_due_at set not null,
  alter column resolution_due_at set not null;

alter table support_tickets drop constraint if exists support_tickets_assigned_team_check;
alter table support_tickets add constraint support_tickets_assigned_team_check check (
  assigned_team in ('it_service_desk','security_operations','endpoint_operations')
);
alter table support_tickets drop constraint if exists support_tickets_resolution_code_check;
alter table support_tickets add constraint support_tickets_resolution_code_check check (
  resolution_code is null or resolution_code in (
    'resolved','user_education','configuration_change','policy_change','software_fix','hardware_fix',
    'duplicate','not_reproducible','security_containment','other'
  )
);
alter table support_tickets drop constraint if exists support_tickets_sla_pause_check;
alter table support_tickets add constraint support_tickets_sla_pause_check check (sla_paused_seconds >= 0);

update support_tickets set record = record || jsonb_strip_nulls(jsonb_build_object(
  'assignedTeam', assigned_team,
  'assigneeIamUserId', assignee_iam_user_id,
  'firstResponseDueAt', first_response_due_at,
  'resolutionDueAt', resolution_due_at,
  'firstRespondedAt', first_responded_at,
  'resolvedAt', resolved_at,
  'closedAt', closed_at,
  'slaPausedAt', sla_paused_at,
  'slaPausedSeconds', sla_paused_seconds,
  'resolutionCode', resolution_code,
  'resolutionSummary', resolution_summary,
  'reopenCount', reopen_count,
  'reopenedAt', reopened_at,
  'escalatedAt', escalated_at,
  'escalationReason', escalation_reason
));

create index if not exists support_tickets_assignment_idx
  on support_tickets (tenant_id, organization_id, environment_id, assigned_team, assignee_iam_user_id, updated_at desc);
create index if not exists support_tickets_sla_idx
  on support_tickets (tenant_id, organization_id, environment_id, state, resolution_due_at, first_response_due_at);

-- Rebuild R3 read indexes so the professional lifecycle and team search are reflected in query plans.
drop index if exists support_tickets_queue_keyset_idx;
create index support_tickets_queue_keyset_idx
  on support_tickets (
    tenant_id, organization_id, environment_id,
    (case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end),
    (case state
      when 'waiting_on_it' then 0 when 'open' then 1 when 'triaged' then 2 when 'assigned' then 3
      when 'in_progress' then 4 when 'waiting_on_employee' then 5 when 'resolved' then 6 else 7 end),
    updated_at desc, id desc
  );

drop index if exists support_tickets_search_fts_idx;
create index support_tickets_search_fts_idx
  on support_tickets using gin (
    to_tsvector(
      'simple',
      coalesce(id,'') || ' ' || coalesce(title,'') || ' ' || coalesce(category,'') || ' ' ||
      coalesce(owner,'') || ' ' || coalesce(assigned_team,'') || ' ' || coalesce(device_id,'') || ' ' ||
      coalesce(agent_id,'') || ' ' || coalesce(endpoint_user_key,'')
    )
  );

create table if not exists support_internal_notes (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  ticket_id text not null references support_tickets(id) on delete cascade,
  author_iam_user_id text not null references iam_users(id) on delete restrict,
  author_name text not null,
  body text not null check (length(body) between 1 and 8000),
  created_at timestamptz not null default now()
);
create index if not exists support_internal_notes_ticket_idx
  on support_internal_notes (tenant_id, organization_id, environment_id, ticket_id, created_at desc, id desc);

create table if not exists support_ticket_history (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  ticket_id text not null references support_tickets(id) on delete cascade,
  action text not null check (action in (
    'created','triaged','assigned','reassigned','state_changed','priority_changed','sla_paused','sla_resumed',
    'note_added','resolved','reopened','escalated','closed'
  )),
  actor_iam_user_id text references iam_users(id) on delete set null,
  actor_name text not null,
  summary text not null,
  from_state text,
  to_state text,
  from_team text,
  to_team text,
  assignee_iam_user_id text references iam_users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists support_ticket_history_ticket_idx
  on support_ticket_history (tenant_id, organization_id, environment_id, ticket_id, created_at desc, id desc);

alter table support_internal_notes enable row level security;
alter table support_internal_notes force row level security;
create policy insideer_scope_policy on support_internal_notes
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

alter table support_ticket_history enable row level security;
alter table support_ticket_history force row level security;
create policy insideer_scope_policy on support_ticket_history
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

alter table support_realtime_events drop constraint if exists support_realtime_events_event_type_check;
alter table support_realtime_events add constraint support_realtime_events_event_type_check check (event_type in (
  'ticket.created','ticket.updated','ticket.deleted',
  'message.created','message.updated','message.receipt',
  'session.created','session.updated','session.audit','provider.event',
  'note.created','ticket.history'
));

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

drop trigger if exists support_internal_note_realtime_event on support_internal_notes;
create trigger support_internal_note_realtime_event after insert on support_internal_notes
  for each row execute function insideer_emit_support_realtime_event();
drop trigger if exists support_ticket_history_realtime_event on support_ticket_history;
create trigger support_ticket_history_realtime_event after insert on support_ticket_history
  for each row execute function insideer_emit_support_realtime_event();

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values
  ('support_internal_notes','environment','customer_operational','force_rls',true,'Internal technician collaboration notes. Never synchronized to endpoint Agents.',now()),
  ('support_ticket_history','environment','customer_operational','force_rls',true,'Immutable support ownership and lifecycle chronology.',now())
on conflict(table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;

comment on table support_internal_notes is 'Internal-only technician notes. Excluded from Agent support sync and employee-visible support messages.';
comment on table support_ticket_history is 'Append-only lifecycle and ownership chronology for professional Support operations.';
