-- Phase 8 D2: immutable, first-class DetectionEvidenceV1 analytic records.
create table if not exists detection_evidence_v1 (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  evidence_id text not null,
  evidence_event_id text not null,
  alert_event_id text not null,
  schema_version text not null check (schema_version = '1.0'),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  integrity_state text not null check (integrity_state in ('verified','unverified','mismatch','unsupported')),
  source_event_id text not null,
  agent_session_id text,
  source_sequence_number bigint check (source_sequence_number is null or source_sequence_number >= 0),
  causality_id text,
  rule_id text not null,
  rule_version text not null,
  rule_mode text not null check (rule_mode in ('audit','warn','block')),
  matched boolean not null check (matched),
  risk_score smallint not null check (risk_score between 0 and 100),
  risk_level text not null check (risk_level in ('normal','guarded','elevated','high','critical')),
  category text not null,
  action text not null,
  outcome text not null,
  kind text not null check (kind in ('event','state','finding','control')),
  dataset text not null,
  attack_mappings jsonb not null check (jsonb_typeof(attack_mappings) = 'array' and jsonb_array_length(attack_mappings) <= 16),
  matched_factors jsonb not null check (jsonb_typeof(matched_factors) = 'array' and jsonb_array_length(matched_factors) <= 32),
  risk_factors jsonb not null check (jsonb_typeof(risk_factors) = 'array' and jsonb_array_length(risk_factors) <= 32),
  entity_ids jsonb not null check (jsonb_typeof(entity_ids) = 'array' and jsonb_array_length(entity_ids) <= 16),
  truth_state text not null check (truth_state in ('provider_observed','simulated','delayed','partial')),
  provider_id text not null,
  provider_state text not null check (provider_state in ('starting','active','degraded','error','disabled','not_supported')),
  collection_mode text not null check (collection_mode in ('starting','native_event','native_wake_reconciled','reconciliation','filesystem_notify','session_bridge','polling_metadata','internal_runtime','composite','simulated','unavailable')),
  coverage text not null check (coverage in ('full','partial','unavailable','unknown')),
  coverage_scope text not null,
  loss_counter bigint not null check (loss_counter >= 0),
  restart_counter bigint not null check (restart_counter >= 0),
  quality_observed_at timestamptz,
  observation_time timestamptz not null,
  completeness text not null check (completeness in ('complete','partial','provider_limited','simulated')),
  missing_evidence jsonb not null check (jsonb_typeof(missing_evidence) = 'array' and jsonb_array_length(missing_evidence) <= 16),
  privacy_boundary text not null,
  screenshot_evidence_ids jsonb not null check (jsonb_typeof(screenshot_evidence_ids) = 'array' and jsonb_array_length(screenshot_evidence_ids) <= 16),
  evidence_created_at timestamptz not null,
  ingested_at timestamptz not null default now(),
  primary key (tenant_id, organization_id, environment_id, evidence_id),
  unique (tenant_id, organization_id, environment_id, evidence_event_id),
  unique (tenant_id, organization_id, environment_id, alert_event_id)
);

create index if not exists detection_evidence_v1_source_idx
  on detection_evidence_v1 (tenant_id, organization_id, environment_id, source_event_id);
create index if not exists detection_evidence_v1_rule_idx
  on detection_evidence_v1 (tenant_id, organization_id, environment_id, rule_id, rule_version);
create index if not exists detection_evidence_v1_causality_idx
  on detection_evidence_v1 (tenant_id, organization_id, environment_id, causality_id)
  where causality_id is not null;
create index if not exists detection_evidence_v1_observation_idx
  on detection_evidence_v1 (tenant_id, organization_id, environment_id, observation_time desc);

alter table detection_evidence_v1 enable row level security;
alter table detection_evidence_v1 force row level security;
drop policy if exists detection_evidence_v1_scope_policy on detection_evidence_v1;
create policy detection_evidence_v1_scope_policy on detection_evidence_v1
  using (insideer_scope_matches(tenant_id, organization_id, environment_id))
  with check (insideer_scope_matches(tenant_id, organization_id, environment_id));

create or replace function reject_detection_evidence_v1_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'DetectionEvidenceV1 records are immutable';
end;
$$;

drop trigger if exists detection_evidence_v1_immutable on detection_evidence_v1;
create trigger detection_evidence_v1_immutable
before update or delete on detection_evidence_v1
for each row execute function reject_detection_evidence_v1_mutation();

insert into platform_table_classification(
  table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at
) values (
  'detection_evidence_v1','environment','customer_security','force_rls',true,
  'Immutable typed DetectionEvidenceV1 analytic facts and source/alert bindings; no raw telemetry payload or arbitrary metadata authority.',now()
)
on conflict(table_name) do update set
  scope_class=excluded.scope_class,data_class=excluded.data_class,isolation_strategy=excluded.isolation_strategy,
  contains_customer_data=excluded.contains_customer_data,rationale=excluded.rationale,updated_at=excluded.updated_at;

