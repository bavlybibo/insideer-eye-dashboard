create table if not exists detection_efficacy_runs (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  id text not null,
  corpus_id text not null,
  corpus_version text not null,
  attack_framework text not null,
  attack_framework_version text not null,
  evidence_mode text not null check (evidence_mode in ('synthetic_replay','live_atomic','mixed')),
  verdict text not null check (verdict in ('MEASURED','PASS','FAIL')),
  threshold_verdict text not null check (threshold_verdict in ('PASS','FAIL')),
  attack_case_recall_percent double precision not null check (attack_case_recall_percent between 0 and 100),
  technique_coverage_percent double precision not null check (technique_coverage_percent between 0 and 100),
  tactic_coverage_percent double precision not null check (tactic_coverage_percent between 0 and 100),
  benign_specificity_percent double precision not null check (benign_specificity_percent between 0 and 100),
  false_positive_rate_percent double precision not null check (false_positive_rate_percent between 0 and 100),
  p50_analytic_evaluation_ms double precision not null check (p50_analytic_evaluation_ms >= 0),
  p95_analytic_evaluation_ms double precision not null check (p95_analytic_evaluation_ms >= 0),
  p99_analytic_evaluation_ms double precision not null check (p99_analytic_evaluation_ms >= 0),
  report_sha256 text not null check (report_sha256 ~ '^[0-9a-f]{64}$'),
  started_at timestamptz not null,
  finished_at timestamptz not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, organization_id, environment_id, id)
);

create index if not exists detection_efficacy_runs_scope_time_idx
  on detection_efficacy_runs (tenant_id, organization_id, environment_id, finished_at desc);

alter table detection_efficacy_runs enable row level security;
alter table detection_efficacy_runs force row level security;

drop policy if exists detection_efficacy_runs_scope_policy on detection_efficacy_runs;
create policy detection_efficacy_runs_scope_policy on detection_efficacy_runs
using (insideer_scope_matches(tenant_id, organization_id, environment_id))
with check (insideer_scope_matches(tenant_id, organization_id, environment_id));
