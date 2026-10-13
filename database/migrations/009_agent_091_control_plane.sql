-- INSIDEER EYE Agent 0.9.1 control-plane integration.
-- Additive migration: preserves existing enrollment, heartbeat, telemetry and command history.

alter table agent_commands
  drop constraint if exists agent_commands_command_type_check;

alter table agent_commands
  add constraint agent_commands_command_type_check
  check (command_type in (
    'collect_snapshot', 'refresh_policy', 'flush_event_queue',
    'restart_agent', 'run_connection_test',
    'terminate_process', 'lock_workstation',
    'restrict_usb_storage', 'restore_usb_storage',
    'isolate_network', 'release_network',
    'terminate_process_tree', 'quarantine_file', 'restore_quarantined_file',
    'block_file_hash', 'unblock_file_hash',
    'isolate_program_network', 'release_program_network',
    'collect_forensic_package',
    'set_removable_read_only', 'restore_removable_write_access',
    'disable_usb_device', 'enable_usb_device'
  ));

create table if not exists agent_software_inventory (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  device_id text not null,
  snapshot_id text not null,
  observed_at timestamptz not null,
  received_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, agent_id, snapshot_id),
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists agent_software_inventory_scope_time_idx
  on agent_software_inventory (tenant_id, organization_id, environment_id, observed_at desc);
create index if not exists agent_software_inventory_agent_time_idx
  on agent_software_inventory (tenant_id, agent_id, observed_at desc);

create table if not exists agent_exposure_assessments (
  tenant_id text not null,
  organization_id text not null,
  environment_id text not null,
  agent_id text not null,
  device_id text not null,
  assessment_id text not null,
  inventory_snapshot_id text not null,
  provider text not null,
  assessed_at timestamptz not null,
  record jsonb not null,
  primary key (tenant_id, agent_id, assessment_id),
  foreign key (tenant_id, agent_id)
    references managed_agents (tenant_id, id)
    on delete cascade
);
create index if not exists agent_exposure_assessments_scope_time_idx
  on agent_exposure_assessments (tenant_id, organization_id, environment_id, assessed_at desc);
create index if not exists agent_exposure_assessments_agent_time_idx
  on agent_exposure_assessments (tenant_id, agent_id, assessed_at desc);
