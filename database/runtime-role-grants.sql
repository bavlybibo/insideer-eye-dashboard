-- INSIDEER EYE 0.63 â€” least-privilege runtime database grants.
-- The deployment creates insideer_runtime with LOGIN/NOSUPERUSER/NOBYPASSRLS before applying this file.

grant connect on database insideer_eye to insideer_runtime;
grant pg_monitor to insideer_runtime;
grant usage on schema public to insideer_runtime;
grant select, insert, update, delete on all tables in schema public to insideer_runtime;
grant usage, select on all sequences in schema public to insideer_runtime;
grant execute on all functions in schema public to insideer_runtime;

alter default privileges for role insideer in schema public
  grant select, insert, update, delete on tables to insideer_runtime;
alter default privileges for role insideer in schema public
  grant usage, select on sequences to insideer_runtime;
alter default privileges for role insideer in schema public
  grant execute on functions to insideer_runtime;

-- 0.63 append-only history: the application may append but cannot rewrite or erase security chronology.
revoke update, delete on table security_audit_events from insideer_runtime;
revoke update, delete on table agent_command_events from insideer_runtime;
revoke update, delete on table remote_support_audit_entries from insideer_runtime;
revoke update, delete on table incident_case_decisions from insideer_runtime;
revoke update, delete on table incident_case_activity from insideer_runtime;
revoke update, delete on table remediation_activity from insideer_runtime;
revoke update, delete on table exposure_remediation_activity from insideer_runtime;
revoke update, delete on table integration_activity from insideer_runtime;
revoke update, delete on table audit_export_receipts from insideer_runtime;
revoke update, delete on table detection_evidence_v1 from insideer_runtime;
revoke update, delete on table iam_authorization_decisions from insideer_runtime;
revoke update, delete on table agent_authority_receipts from insideer_runtime;

-- Deployment-global governance metadata is owner/maintenance-written and application-read-only.
revoke insert, update, delete on table platform_table_classification from insideer_runtime;
revoke insert, update, delete on table platform_backup_receipts from insideer_runtime;
revoke insert, update, delete on table platform_restore_receipts from insideer_runtime;
revoke insert, update, delete on table schema_migrations from insideer_runtime;

-- Qualification recovery: provider workload credential digests are scheduler/authenticator-only.
-- The main application runtime must not read or mutate cross-tenant provider identities.
revoke all on table remediation_provider_identities from insideer_runtime;

-- Qualification closure pass 2: workload identity material/audit are never application-runtime tables.
revoke all on table remediation_provider_identities from insideer_runtime;
revoke all on table remediation_provider_identity_events from insideer_runtime;

-- Immutable behavior evidence and reviews.
revoke update,delete on table behavior_actor_bindings,behavior_daily_inputs,behavior_coverage_evidence,behavior_review_events from insideer_runtime;
revoke delete on table behavior_analyses from insideer_runtime;
