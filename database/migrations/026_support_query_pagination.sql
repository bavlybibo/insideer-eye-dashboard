-- Insideer Eye 0.63.3 R3 — Support query/pagination refactor.
-- Adds stable keyset-read indexes and ticket/message lookup indexes used by the
-- server-paged Support workspace. Existing FORCE-RLS policies remain authoritative.

create index if not exists support_tickets_queue_keyset_idx
  on support_tickets (
    tenant_id,
    organization_id,
    environment_id,
    (case priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end),
    (case state when 'waiting_on_it' then 0 when 'open' then 1 when 'waiting_on_employee' then 2 when 'assigned' then 3 when 'resolved' then 4 else 5 end),
    updated_at desc,
    id desc
  );

create index if not exists support_messages_ticket_keyset_idx
  on support_messages (tenant_id, organization_id, environment_id, ticket_id, created_at desc, id desc);

create index if not exists remote_support_ticket_active_idx
  on remote_support_sessions (tenant_id, organization_id, environment_id, ticket_id, updated_at desc)
  where state in ('requested','waiting_for_consent','active','paused');

create index if not exists support_tickets_search_fts_idx
  on support_tickets using gin (
    to_tsvector(
      'simple',
      coalesce(id,'') || ' ' || coalesce(title,'') || ' ' || coalesce(category,'') || ' ' ||
      coalesce(owner,'') || ' ' || coalesce(device_id,'') || ' ' || coalesce(agent_id,'') || ' ' ||
      coalesce(endpoint_user_key,'')
    )
  );

comment on index support_tickets_queue_keyset_idx is
  'R3 stable support queue keyset pagination ordered by priority, state, update time and id within RLS scope.';
comment on index support_messages_ticket_keyset_idx is
  'R3 lazy conversation history keyset pagination for one support ticket.';
