-- Existing bindings remain retained but cannot establish native model eligibility without source proof.
alter table behavior_actor_bindings add column source_proof_event_id text;
comment on column behavior_actor_bindings.source_proof_event_id is
 'Immutable native event inspected by the authorized directory administrator at binding time; legacy NULL is unverified.';
create index behavior_source_coverage_lookup on telemetry_events
 (tenant_id,organization_id,environment_id,occurred_at)
 where record->>'eventType'='behavior_coverage_report';

-- Invoker security preserves RLS: a new binding can only reference an observed actor visible in its own scope.
create function verify_behavior_actor_source() returns trigger language plpgsql as $$
begin
 if new.source_proof_event_id is null or not exists (
  select 1 from telemetry_events e where e.tenant_id=new.tenant_id and e.organization_id=new.organization_id
   and e.environment_id=new.environment_id and e.id=new.source_proof_event_id
   and e.record->>'deviceId'=new.device_id and e.record->>'userId'=new.local_actor
   and e.truth_state in ('provider_observed','partial') and e.simulated_scenario_id is null
   and e.record#>>'{metadata,actorAttribution}' in ('kernel_audit_loginuid','native_audit_subject_sid')
   and coalesce(e.record#>>'{metadata,actorKind}','user') not in ('system','service'))
 then raise exception 'BEHAVIOR_ACTOR_SOURCE_PROOF_REQUIRED'; end if;
 return new;
end $$;
create trigger behavior_binding_source_required before insert on behavior_actor_bindings
 for each row execute function verify_behavior_actor_source();
