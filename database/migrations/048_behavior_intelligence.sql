-- Additive end-of-day model evidence. Existing telemetry, command and identity tables are unchanged.
create table behavior_actor_bindings (
 tenant_id text not null, organization_id text not null, environment_id text not null,
 device_id text not null, local_actor text not null, user_id text not null,
 verified_by text not null, created_at timestamptz not null default now(),
 primary key(tenant_id,organization_id,environment_id,device_id,local_actor)
);
create table behavior_coverage_evidence (
 tenant_id text not null, organization_id text not null, environment_id text not null, id text not null,
 user_id text not null, device_id text not null, category text not null check(category in ('logon_events','file_events','device_events')),
 state text not null check(state in ('complete','partial','unsupported','missing')),
 start_utc timestamptz not null,end_utc timestamptz not null,record jsonb not null,
 check(end_utc>start_utc), primary key(tenant_id,organization_id,environment_id,id)
);
create table behavior_daily_inputs (
 tenant_id text not null,organization_id text not null,environment_id text not null,
 user_id text not null,analysis_date date not null,input_sha256 text not null check(input_sha256~'^[a-f0-9]{64}$'),
 record jsonb not null,created_at timestamptz not null default now(),
 primary key(tenant_id,organization_id,environment_id,user_id,analysis_date,input_sha256)
);
create table behavior_analyses (
 tenant_id text not null,organization_id text not null,environment_id text not null,id text not null,
 user_id text not null,analysis_date date not null,model_sha256 text not null,input_sha256 text not null,
 state text not null check(state in ('blocked','pending','running','completed','failed')),
 attempt_token text,lease_until timestamptz,attempt_count integer not null default 0,
 record jsonb not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(tenant_id,organization_id,environment_id,id),
 unique(tenant_id,organization_id,environment_id,user_id,analysis_date,model_sha256,input_sha256)
);
create table behavior_review_events (
 tenant_id text not null,organization_id text not null,environment_id text not null,id text not null,
 analysis_id text not null,reviewer_id text not null,
 disposition text not null check(disposition in ('needs_context','benign_anomaly','escalate_for_review','insufficient_evidence')),
 note text not null check(length(note)<=2000),created_at timestamptz not null default now(),
 primary key(tenant_id,organization_id,environment_id,id),
 foreign key(tenant_id,organization_id,environment_id,analysis_id) references behavior_analyses(tenant_id,organization_id,environment_id,id)
);
-- Minimal cross-scope routing metadata: no user IDs, features, evidence bodies or predictions.
create table behavior_schedule_index (
 tenant_id text not null,organization_id text not null,environment_id text not null,job_id text not null,
 available_at timestamptz not null default now(),done boolean not null default false,
 primary key(tenant_id,organization_id,environment_id,job_id),
 foreign key(tenant_id,organization_id,environment_id,job_id) references behavior_analyses(tenant_id,organization_id,environment_id,id)
);
create index behavior_analyses_scope_date on behavior_analyses(tenant_id,organization_id,environment_id,analysis_date desc,updated_at desc);
create index behavior_schedule_due on behavior_schedule_index(available_at) where not done;
do $$
declare t text;
begin
 foreach t in array array['behavior_actor_bindings','behavior_coverage_evidence','behavior_daily_inputs','behavior_analyses','behavior_review_events','behavior_schedule_index'] loop
  execute format('alter table %I enable row level security',t);
  execute format('alter table %I force row level security',t);
  execute format('create policy behavior_scope_policy on %I using (insideer_scope_matches(tenant_id,organization_id,environment_id)) with check (insideer_scope_matches(tenant_id,organization_id,environment_id))',t);
  insert into platform_table_classification(table_name,scope_class,data_class,isolation_strategy,contains_customer_data,rationale,updated_at)
   values(t,'environment','customer_security','force_rls',true,'Scoped end-of-day behavior evidence; scheduler index contains routing metadata only.',now());
 end loop;
end $$;
create function reject_behavior_evidence_mutation() returns trigger language plpgsql as $$
begin raise exception 'Behavior analysis evidence is append-only';end;
$$;
create trigger behavior_daily_immutable before update or delete on behavior_daily_inputs
 for each row execute function reject_behavior_evidence_mutation();
create trigger behavior_review_immutable before update or delete on behavior_review_events
 for each row execute function reject_behavior_evidence_mutation();
create trigger behavior_coverage_immutable before update or delete on behavior_coverage_evidence
 for each row execute function reject_behavior_evidence_mutation();
create function protect_completed_behavior_analysis() returns trigger language plpgsql as $$
begin
 if old.state in ('completed','blocked','failed') then raise exception 'Completed behavior analysis is immutable'; end if;
 return new;
end;
$$;
create trigger behavior_completed_immutable before update or delete on behavior_analyses
 for each row execute function protect_completed_behavior_analysis();

-- JSON evidence must describe the same authoritative SQL scope and subject.
alter table behavior_daily_inputs add constraint behavior_daily_record_scope check (
 coalesce(jsonb_typeof(record)='object' and record#>>'{row,tenantId}'=tenant_id
 and record#>>'{row,organizationId}'=organization_id and record#>>'{row,environmentId}'=environment_id
 and record#>>'{row,userId}'=user_id and record#>>'{row,date}'=analysis_date::text,false));
alter table behavior_coverage_evidence add constraint behavior_coverage_record_scope check (
 coalesce(jsonb_typeof(record)='object' and record->>'tenantId'=tenant_id
 and record->>'organizationId'=organization_id and record->>'environmentId'=environment_id
 and record->>'userId'=user_id and record->>'deviceId'=device_id and record->>'category'=category
 and record->>'state'=state and (record->>'startUtc')::timestamptz=start_utc
 and (record->>'endUtc')::timestamptz=end_utc,false));
alter table behavior_analyses add constraint behavior_analysis_record_scope check (
 coalesce(jsonb_typeof(record)='object' and record->>'tenantId'=tenant_id
 and record->>'organizationId'=organization_id and record->>'environmentId'=environment_id
 and record->>'userId'=user_id and record->>'date'=analysis_date::text
 and record#>>'{model,modelSha256}'=model_sha256,false));
create trigger behavior_binding_immutable before update or delete on behavior_actor_bindings
 for each row execute function reject_behavior_evidence_mutation();
