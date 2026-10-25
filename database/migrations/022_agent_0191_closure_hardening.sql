-- INSIDEER EYE 0.63.2 closure hardening
-- Additive upgrade for Endpoint Operations redelivery and governed visual-evidence retention.

alter table agent_endpoint_operations_actions add column if not exists last_delivery_at timestamptz;
alter table agent_endpoint_operations_actions add column if not exists delivery_attempts integer not null default 0;
DO $$ BEGIN
  IF NOT EXISTS (
    select 1 from pg_constraint where conname='agent_endpoint_operations_actions_delivery_attempts_check' and conrelid='agent_endpoint_operations_actions'::regclass
  ) THEN
    alter table agent_endpoint_operations_actions add constraint agent_endpoint_operations_actions_delivery_attempts_check check (delivery_attempts >= 0);
  END IF;
END $$;
create index if not exists agent_endpoint_operations_actions_redelivery_idx
  on agent_endpoint_operations_actions (tenant_id, agent_id, state, last_delivery_at, created_at);

alter table agent_technician_access add column if not exists failed_code_attempts integer not null default 0;
DO $$ BEGIN
  IF NOT EXISTS (
    select 1 from pg_constraint where conname='agent_technician_access_failed_code_attempts_check' and conrelid='agent_technician_access'::regclass
  ) THEN
    alter table agent_technician_access add constraint agent_technician_access_failed_code_attempts_check check (failed_code_attempts between 0 and 5);
  END IF;
END $$;

alter table data_retention_policies drop constraint if exists data_retention_policies_data_class_check;
alter table data_retention_policies add constraint data_retention_policies_data_class_check
  check (data_class in ('telemetry','agent_health','integration_events','hunting_runs','detection_runs','support_messages','visual_evidence','security_audit'));

alter table legal_holds drop constraint if exists legal_holds_data_class_check;
alter table legal_holds add constraint legal_holds_data_class_check
  check (data_class in ('all','telemetry','agent_health','integration_events','hunting_runs','detection_runs','support_messages','visual_evidence','security_audit'));

comment on column agent_endpoint_operations_actions.last_delivery_at is 'Last delivery lease timestamp; delivered actions may be safely offered again after the lease expires until a terminal result is recorded.';
comment on column agent_endpoint_operations_actions.delivery_attempts is 'Count of delivery attempts for reliability diagnostics. Action identity remains stable across redelivery.';

comment on column agent_technician_access.failed_code_attempts is 'Bounded authorization-code failures; the challenge is failed closed after five incorrect attempts.';
