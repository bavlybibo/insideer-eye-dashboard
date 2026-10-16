-- INSIDEER EYE 0.56.0 — Unified Endpoint Identity & Support
-- Additive Agent 0.14.5 identity linking, secure employee support, delivery receipts,
-- and attended remote-support control state. Support message content is intentionally
-- stored here and is never copied into telemetry_events.

create table if not exists endpoint_identity_links (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  endpoint_user_key text not null,
  device_id text not null,
  agent_id text,
  iam_user_id text references iam_users(id) on delete set null,
  state text not null check (state in ('linked','unlinked','review')),
  match_method text not null check (match_method in ('explicit','exact_username','unmatched')),
  confidence integer not null check (confidence between 0 and 100),
  linked_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, organization_id, environment_id, endpoint_user_key, device_id)
);
create index if not exists endpoint_identity_links_iam_idx on endpoint_identity_links (tenant_id, iam_user_id, updated_at desc);
create index if not exists endpoint_identity_links_endpoint_idx on endpoint_identity_links (tenant_id, endpoint_user_key, device_id);

create table if not exists support_tickets (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  device_id text not null,
  endpoint_user_key text,
  iam_user_id text references iam_users(id) on delete set null,
  category text not null,
  title text not null,
  state text not null check (state in ('open','assigned','waiting_on_employee','waiting_on_it','resolved','closed')),
  priority text not null check (priority in ('low','normal','high','urgent')),
  owner text not null,
  related_event_id text,
  unread_messages integer not null default 0 check (unread_messages >= 0),
  requires_employee_action boolean not null default false,
  record jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  foreign key (tenant_id, agent_id) references managed_agents(tenant_id, id) on delete cascade
);
create index if not exists support_tickets_scope_state_idx on support_tickets (tenant_id, organization_id, environment_id, state, updated_at desc);
create index if not exists support_tickets_agent_idx on support_tickets (tenant_id, agent_id, updated_at desc);
create index if not exists support_tickets_iam_idx on support_tickets (tenant_id, iam_user_id, updated_at desc);

create table if not exists support_messages (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  ticket_id text not null references support_tickets(id) on delete cascade,
  agent_id text not null,
  sender_role text not null check (sender_role in ('employee','it_support','security_team','system')),
  sender_display_name text not null,
  body text not null,
  kind text not null check (kind in ('chat','security_prompt','ticket_status','system_notice')),
  delivery_state text not null check (delivery_state in ('queued','sent','delivered','displayed','acknowledged','replied')),
  requires_acknowledgement boolean not null default false,
  quick_replies jsonb not null default '[]'::jsonb,
  related_event_id text,
  delivered_at timestamptz,
  displayed_at timestamptz,
  acknowledged_at timestamptz,
  replied_at timestamptz,
  record jsonb not null,
  created_at timestamptz not null
);
create index if not exists support_messages_ticket_time_idx on support_messages (tenant_id, ticket_id, created_at);
create index if not exists support_messages_agent_time_idx on support_messages (tenant_id, agent_id, created_at desc);

create table if not exists support_message_receipts (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  message_id text not null references support_messages(id) on delete cascade,
  agent_id text not null,
  state text not null check (state in ('queued','sent','delivered','displayed','acknowledged','replied')),
  actor text not null,
  reply_recorded boolean not null default false,
  record jsonb not null,
  observed_at timestamptz not null,
  unique (message_id, state)
);
create index if not exists support_receipts_message_idx on support_message_receipts (tenant_id, message_id, observed_at);

create table if not exists remote_support_sessions (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  ticket_id text not null references support_tickets(id) on delete cascade,
  agent_id text not null,
  device_id text not null,
  endpoint_user_key text,
  iam_user_id text references iam_users(id) on delete set null,
  state text not null check (state in ('requested','waiting_for_consent','active','paused','ended','declined','expired','failed')),
  access_level text not null check (access_level in ('view_only','control','elevated')),
  technician jsonb not null,
  reason text not null,
  pending_request jsonb,
  consented_at timestamptz,
  started_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  elevation_expires_at timestamptz,
  employee_can_pause boolean not null default true,
  employee_can_end boolean not null default true,
  visible_session_banner boolean not null default true,
  clipboard_sharing_enabled boolean not null default false,
  file_transfer_enabled boolean not null default false,
  provider text not null,
  provider_state text not null,
  record jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  foreign key (tenant_id, agent_id) references managed_agents(tenant_id, id) on delete cascade
);
create index if not exists remote_support_agent_state_idx on remote_support_sessions (tenant_id, agent_id, state, updated_at desc);
create index if not exists remote_support_ticket_idx on remote_support_sessions (tenant_id, ticket_id, updated_at desc);

create table if not exists remote_support_audit_entries (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  session_id text not null references remote_support_sessions(id) on delete cascade,
  event text not null,
  actor text not null,
  detail text not null,
  access_level text check (access_level in ('view_only','control','elevated')),
  record jsonb not null,
  observed_at timestamptz not null
);
create index if not exists remote_support_audit_session_idx on remote_support_audit_entries (tenant_id, session_id, observed_at);

create table if not exists agent_support_revisions (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, agent_id),
  foreign key (tenant_id, agent_id) references managed_agents(tenant_id, id) on delete cascade
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'endpoint_identity_links','support_tickets','support_messages','support_message_receipts',
    'remote_support_sessions','remote_support_audit_entries','agent_support_revisions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (select 1 from pg_policies where schemaname=current_schema() and tablename=t and policyname='insideer_scope_policy') THEN
      EXECUTE format('CREATE POLICY insideer_scope_policy ON %I USING (insideer_scope_matches(tenant_id, organization_id, environment_id)) WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id))', t);
    END IF;
  END LOOP;
END $$;

comment on table endpoint_identity_links is 'Explicit/recorded association between privacy-safe endpoint user keys and canonical IAM identities.';
comment on table support_messages is 'Intentional IT/Security/employee support communication. This content is not endpoint telemetry.';
comment on table remote_support_sessions is 'Attended remote-support authorization and provider truth; never a hidden remote-control channel.';
