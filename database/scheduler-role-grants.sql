-- INSIDEER EYE 0.63 â€” dedicated cross-scope routing role.
-- insideer_scheduler intentionally has BYPASSRLS, but receives privileges ONLY on minimal routing indexes.
-- It must never receive customer-content table access.
grant connect on database insideer_eye to insideer_scheduler;
grant usage on schema public to insideer_scheduler;
revoke all on all tables in schema public from insideer_scheduler;
grant select, update on table detection_rule_schedule_index to insideer_scheduler;
grant select, update on table remediation_provider_queue_index to insideer_scheduler;
grant select, update on table integration_schedule_index to insideer_scheduler;
grant select, update on table hunting_schedule_index to insideer_scheduler;
grant select, update on table telemetry_processing_recovery_index to insideer_scheduler;

-- Scoped remediation provider workload identity lookup/last-authentication timestamp.
grant select, update (last_authenticated_at) on table remediation_provider_identities to insideer_scheduler;

-- Qualification closure pass 2: provider workload authentication/use attribution.
grant insert on table remediation_provider_identity_events to insideer_scheduler;

-- Behavior scheduler reads only opaque job/scope routing metadata.
grant select,update on table behavior_schedule_index to insideer_scheduler;
