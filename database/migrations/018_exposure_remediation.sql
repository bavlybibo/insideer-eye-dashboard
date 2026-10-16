-- INSIDEER EYE 0.61.0 — Exposure → Remediation.
-- Additive governance layer. Applicability remains evidence-derived; remediation verification never rewrites source findings.

create table if not exists exposure_remediation_objectives (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  cve_id text not null,
  state text not null check (state in ('open','planned','in_progress','verification_pending','verified','deferred','risk_accepted')),
  owner_id text not null,
  due_at timestamptz not null,
  maintenance_start_at timestamptz,
  maintenance_end_at timestamptz,
  control_state text not null check (control_state in ('unknown','none','partial','strong')),
  compensating_control text,
  exception_reason text,
  exception_expires_at timestamptz,
  priority_score integer not null check (priority_score between 0 and 100),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  verified_at timestamptz,
  record jsonb not null,
  unique (tenant_id, organization_id, environment_id, cve_id)
);
create index if not exists exposure_remediation_objectives_scope_idx
  on exposure_remediation_objectives (tenant_id, organization_id, environment_id, state, due_at, priority_score desc);

create table if not exists exposure_remediation_activity (
  id text primary key,
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  objective_id text not null references exposure_remediation_objectives(id) on delete cascade,
  event_type text not null,
  actor_id text not null,
  what text not null,
  why text not null,
  evidence jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null
);
create index if not exists exposure_remediation_activity_scope_idx
  on exposure_remediation_activity (tenant_id, organization_id, environment_id, objective_id, occurred_at desc);

alter table remediation_campaigns add column if not exists exposure_objective_id text references exposure_remediation_objectives(id) on delete set null;
alter table remediation_campaigns add column if not exists due_at timestamptz;
alter table remediation_campaigns add column if not exists maintenance_start_at timestamptz;
alter table remediation_campaigns add column if not exists maintenance_end_at timestamptz;
create index if not exists remediation_campaigns_exposure_objective_idx
  on remediation_campaigns (tenant_id, organization_id, environment_id, exposure_objective_id, updated_at desc)
  where exposure_objective_id is not null;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['exposure_remediation_objectives','exposure_remediation_activity'] LOOP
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

comment on table exposure_remediation_objectives is 'CVE remediation governance objective. Priority is contextual and does not replace source applicability, KEV, EPSS or business criticality evidence.';
comment on table exposure_remediation_activity is 'Who/what/why/evidence/when chronology for exposure remediation governance.';
comment on column remediation_campaigns.exposure_objective_id is 'Optional source exposure objective; execution remains governed by the 0.60 remediation control plane.';
