-- INSIDEER EYE 0.59.0 — Incident Case & Evidence Management.
-- Additive case-management layer. Source incidents, detections, telemetry, evidence and response history are never rewritten or deleted by this migration.

create table if not exists incident_cases (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  title text not null,
  phase text not null check (phase in ('detection','incident','investigation','decision','response','recovery','closure')),
  state text not null check (state in ('open','closed','merged')),
  severity text not null check (severity in ('low','medium','high','critical')),
  owner_id text,
  containment_state text not null default 'none' check (containment_state in ('none','planned','pending_approval','in_progress','contained','verification_pending','verified','released','failed')),
  sla_target_minutes integer not null check (sla_target_minutes between 15 and 100800),
  sla_due_at timestamptz not null,
  sla_source text not null default 'product_default',
  closure_reason text check (closure_reason in ('remediated','false_positive','benign_expected','duplicate','insufficient_evidence','risk_accepted','other')),
  classification text check (classification in ('confirmed_malicious','confirmed_policy_violation','benign_true_positive','false_positive','expected_activity','inconclusive','duplicate')),
  root_cause_category text check (root_cause_category in ('identity','endpoint','application','network','vulnerability','policy','user_action','configuration','unknown')),
  root_cause_summary text,
  merged_into_case_id text references incident_cases(id) on delete set null,
  version integer not null default 1 check (version > 0),
  opened_at timestamptz not null,
  investigation_started_at timestamptz,
  decision_recorded_at timestamptz,
  response_started_at timestamptz,
  recovery_started_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null,
  record jsonb not null default '{}'::jsonb,
  check (
    (state='open' and phase <> 'closure' and closed_at is null)
    or (state in ('closed','merged') and phase='closure' and closed_at is not null)
  )
);
create index if not exists incident_cases_scope_state_idx
  on incident_cases (tenant_id, organization_id, environment_id, state, severity, updated_at desc);
create index if not exists incident_cases_sla_idx
  on incident_cases (tenant_id, organization_id, environment_id, state, sla_due_at);

create table if not exists incident_case_incidents (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  case_id text not null references incident_cases(id) on delete cascade,
  incident_id text not null,
  relation text not null check (relation in ('primary','related','merged','split')),
  added_by text not null,
  added_at timestamptz not null,
  primary key (tenant_id, case_id, incident_id),
  unique (tenant_id, incident_id),
  foreign key (tenant_id, incident_id) references insider_incidents(tenant_id, id) on delete cascade
);
create index if not exists incident_case_incidents_case_idx
  on incident_case_incidents (tenant_id, organization_id, environment_id, case_id, added_at);

create table if not exists incident_case_collaborators (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  case_id text not null references incident_cases(id) on delete cascade,
  user_id text not null references iam_users(id) on delete cascade,
  role text not null check (role in ('lead','contributor','observer')),
  added_by text not null,
  added_at timestamptz not null,
  primary key (tenant_id, case_id, user_id)
);
create index if not exists incident_case_collaborators_case_idx
  on incident_case_collaborators (tenant_id, organization_id, environment_id, case_id, added_at);

create table if not exists incident_case_entries (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  case_id text not null references incident_cases(id) on delete cascade,
  kind text not null check (kind in ('comment','analyst_note')),
  body text not null,
  author_id text not null,
  author_label text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  record jsonb not null
);
create index if not exists incident_case_entries_case_time_idx
  on incident_case_entries (tenant_id, organization_id, environment_id, case_id, created_at desc);

create table if not exists incident_case_evidence_bookmarks (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  case_id text not null references incident_cases(id) on delete cascade,
  evidence_id text not null,
  note text,
  bookmarked_by text not null,
  bookmarked_at timestamptz not null,
  primary key (tenant_id, case_id, evidence_id),
  foreign key (tenant_id, evidence_id) references incident_evidence(tenant_id, id) on delete cascade
);
create index if not exists incident_case_bookmarks_case_idx
  on incident_case_evidence_bookmarks (tenant_id, organization_id, environment_id, case_id, bookmarked_at desc);

create table if not exists incident_case_decisions (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  case_id text not null references incident_cases(id) on delete cascade,
  decision_type text not null check (decision_type in ('scope','severity','containment','disposition','remediation','recovery','escalation','closure')),
  what text not null,
  why text not null,
  actor_id text not null,
  actor_label text not null,
  evidence_ids jsonb not null,
  response_action_ids jsonb not null default '[]'::jsonb,
  occurred_at timestamptz not null,
  record jsonb not null
);
create index if not exists incident_case_decisions_case_time_idx
  on incident_case_decisions (tenant_id, organization_id, environment_id, case_id, occurred_at desc);

create table if not exists incident_case_relations (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  source_case_id text not null references incident_cases(id) on delete cascade,
  target_case_id text not null references incident_cases(id) on delete cascade,
  relation text not null check (relation in ('related','duplicate_of','merged_into','split_from','split_to')),
  reason text not null,
  created_by text not null,
  created_at timestamptz not null,
  check (source_case_id <> target_case_id)
);
create unique index if not exists incident_case_relations_unique_idx
  on incident_case_relations (tenant_id, source_case_id, target_case_id, relation);
create index if not exists incident_case_relations_scope_idx
  on incident_case_relations (tenant_id, organization_id, environment_id, source_case_id, target_case_id, created_at desc);

create table if not exists incident_case_activity (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  case_id text not null references incident_cases(id) on delete cascade,
  event_type text not null,
  actor_id text not null,
  actor_label text not null,
  what text not null,
  why text not null,
  evidence_ids jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null
);
create index if not exists incident_case_activity_case_time_idx
  on incident_case_activity (tenant_id, organization_id, environment_id, case_id, occurred_at desc);

-- Backfill a canonical case for every retained incident. This preserves incident IDs and evidence references.
insert into incident_cases (
  id, tenant_id, organization_id, environment_id, title, phase, state, severity, owner_id,
  containment_state, sla_target_minutes, sla_due_at, sla_source, closure_reason, classification,
  root_cause_category, root_cause_summary, version, opened_at, investigation_started_at,
  response_started_at, recovery_started_at, closed_at, updated_at, record
)
select
  'case_' || i.id,
  i.tenant_id, i.organization_id, i.environment_id,
  coalesce(i.record ->> 'title', i.id),
  case i.status
    when 'new' then 'incident'
    when 'investigating' then 'investigation'
    when 'contained' then 'response'
    when 'monitoring' then 'recovery'
    when 'resolved' then 'closure'
    else 'incident'
  end,
  case when i.status='resolved' then 'closed' else 'open' end,
  i.severity,
  nullif(i.record ->> 'ownerId', ''),
  case
    when i.status='contained' then 'contained'
    when i.status in ('monitoring','resolved') then 'verified'
    else 'none'
  end,
  case i.severity when 'critical' then 60 when 'high' then 240 when 'medium' then 1440 else 4320 end,
  coalesce((i.record ->> 'createdAt')::timestamptz, i.created_at) +
    (case i.severity when 'critical' then interval '60 minutes' when 'high' then interval '240 minutes' when 'medium' then interval '1440 minutes' else interval '4320 minutes' end),
  'product_default',
  case when i.status='resolved' and i.record ->> 'disposition'='false_positive' then 'false_positive' else null end,
  case when i.status='resolved' and i.record ->> 'disposition'='false_positive' then 'false_positive' else null end,
  null,
  null,
  1,
  coalesce((i.record ->> 'createdAt')::timestamptz, i.created_at),
  case when i.status in ('investigating','contained','monitoring','resolved') then i.updated_at else null end,
  case when i.status in ('contained','monitoring','resolved') then i.updated_at else null end,
  case when i.status in ('monitoring','resolved') then i.updated_at else null end,
  case when i.status='resolved' then i.updated_at else null end,
  i.updated_at,
  jsonb_build_object('source','migration_016','incidentId',i.id)
from insider_incidents i
on conflict (id) do nothing;

insert into incident_case_incidents (
  tenant_id, organization_id, environment_id, case_id, incident_id, relation, added_by, added_at
)
select tenant_id, organization_id, environment_id, 'case_' || id, id, 'primary', 'system:migration-016', created_at
from insider_incidents
on conflict (tenant_id, incident_id) do nothing;

-- Preserve accountable ownership as a lead collaborator only when the owner is a valid IAM identity in the same scope.
insert into incident_case_collaborators (
  tenant_id, organization_id, environment_id, case_id, user_id, role, added_by, added_at
)
select
  c.tenant_id, c.organization_id, c.environment_id, c.id, u.id,
  'lead', 'system:migration-016', c.opened_at
from incident_cases c
join iam_users u
  on u.id=c.owner_id
 and u.tenant_id=c.tenant_id
 and u.organization_id=c.organization_id
 and u.environment_id=c.environment_id
where c.owner_id is not null
on conflict (tenant_id, case_id, user_id) do nothing;

insert into incident_case_activity (
  id, tenant_id, organization_id, environment_id, case_id, event_type, actor_id, actor_label,
  what, why, evidence_ids, metadata, occurred_at
)
select
  'act_backfill_' || md5(i.tenant_id || '|' || i.id),
  i.tenant_id, i.organization_id, i.environment_id, 'case_' || i.id,
  'case.backfilled', 'system:migration-016', 'Migration 016',
  'Existing incident attached to canonical case record.',
  'Preserve operational history while introducing case management without rewriting source evidence.',
  coalesce(i.record -> 'evidenceIds', '[]'::jsonb),
  jsonb_build_object('incidentId', i.id, 'previousStatus', i.status),
  i.created_at
from insider_incidents i
on conflict (id) do nothing;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'incident_cases','incident_case_incidents','incident_case_collaborators','incident_case_entries',
    'incident_case_evidence_bookmarks','incident_case_decisions','incident_case_relations','incident_case_activity'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (
      select 1 from pg_policies where schemaname=current_schema() and tablename=t and policyname='insideer_scope_policy'
    ) THEN
      EXECUTE format(
        'CREATE POLICY insideer_scope_policy ON %I USING (insideer_scope_matches(tenant_id, organization_id, environment_id)) WITH CHECK (insideer_scope_matches(tenant_id, organization_id, environment_id))',
        t
      );
    END IF;
  END LOOP;
END $$;

comment on table incident_cases is 'Operational case lifecycle layered over immutable source incidents; a case may contain multiple incident members after an explicit merge.';
comment on table incident_case_decisions is 'Evidence-bound analyst decision register retaining Who / What / Why / Evidence / When.';
comment on table incident_case_activity is 'Append-only operational case activity; source telemetry and evidence are never replaced by activity records.';
comment on table incident_case_relations is 'Non-destructive merge/split/related-case lineage. Merge and split never delete source incidents or evidence.';
