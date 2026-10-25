-- INSIDEER EYE 0.63.3 R5 — Remote support transaction locks and state-machine closure
-- The application serializes ticket/session transitions with row locks; this migration
-- provides the database-level invariant that one support ticket can have at most one
-- non-terminal attended session at a time.

alter table remote_support_sessions
  add column if not exists transition_revision bigint not null default 1;

DO $$
BEGIN
  IF EXISTS (
    select 1
    from remote_support_sessions
    where state in ('requested','waiting_for_consent','active','paused')
    group by tenant_id, organization_id, environment_id, ticket_id
    having count(*) > 1
  ) THEN
    RAISE EXCEPTION 'R5 migration blocked: duplicate non-terminal remote-support sessions exist for at least one support ticket. Resolve them explicitly before retrying migration 028.';
  END IF;
END $$;

create unique index if not exists remote_support_one_nonterminal_session_per_ticket_idx
  on remote_support_sessions (tenant_id, organization_id, environment_id, ticket_id)
  where state in ('requested','waiting_for_consent','active','paused');

create index if not exists remote_support_session_transition_revision_idx
  on remote_support_sessions (tenant_id, organization_id, environment_id, id, transition_revision);

comment on column remote_support_sessions.transition_revision is
  'Monotonic authorization/state revision incremented by serialized employee/operator session transitions.';
comment on index remote_support_one_nonterminal_session_per_ticket_idx is
  'Database invariant: one non-terminal attended remote-support session per scoped support ticket.';

insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
values (
  'remote_support_sessions','environment','customer_operational','force_rls',true,
  'R5 adds a monotonic transition revision and a scoped partial-unique invariant. Session authorization remains employee-consented and FORCE-RLS isolated.',now()
)
on conflict(table_name) do update set
  scope_class=excluded.scope_class,
  data_class=excluded.data_class,
  isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,
  rationale=excluded.rationale,
  updated_at=excluded.updated_at;
