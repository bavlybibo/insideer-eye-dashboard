-- INSIDEER EYE Agent 0.5.0 endpoint-runtime policy and command extensions.
-- This migration is additive and preserves existing enrollment, telemetry and command history.

alter table agent_policy_overrides
  add column if not exists capabilities jsonb,
  add column if not exists privacy jsonb,
  add column if not exists device_controls jsonb;

alter table agent_commands
  drop constraint if exists agent_commands_command_type_check;

alter table agent_commands
  add constraint agent_commands_command_type_check
  check (command_type in (
    'collect_snapshot', 'refresh_policy', 'flush_event_queue',
    'restart_agent', 'run_connection_test',
    'terminate_process', 'lock_workstation',
    'restrict_usb_storage', 'restore_usb_storage',
    'isolate_network', 'release_network'
  ));
