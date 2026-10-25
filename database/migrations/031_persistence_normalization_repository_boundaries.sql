-- INSIDEER EYE 0.63.3 R11 — persistence normalization and compatibility drift guards.
-- Normalized columns are operational truth; record JSONB remains a compatibility/extension snapshot.

update support_tickets set record = record || jsonb_build_object(
  'state', state,
  'priority', priority,
  'owner', owner,
  'assignedTeam', assigned_team,
  'unreadMessages', unread_messages,
  'requiresEmployeeAction', requires_employee_action,
  'slaPausedSeconds', sla_paused_seconds,
  'reopenCount', reopen_count
);

alter table support_tickets drop constraint if exists support_tickets_record_projection_check;
alter table support_tickets add constraint support_tickets_record_projection_check check (
  record ? 'state' and record->>'state' = state and
  record ? 'priority' and record->>'priority' = priority and
  record ? 'owner' and record->>'owner' = owner and
  record ? 'assignedTeam' and record->>'assignedTeam' = assigned_team and
  record ? 'unreadMessages' and (record->>'unreadMessages')::integer = unread_messages and
  record ? 'requiresEmployeeAction' and (record->>'requiresEmployeeAction')::boolean = requires_employee_action and
  record ? 'slaPausedSeconds' and (record->>'slaPausedSeconds')::integer = sla_paused_seconds and
  record ? 'reopenCount' and (record->>'reopenCount')::integer = reopen_count
);

update detection_rules set record = record || jsonb_build_object(
  'state', state,
  'health', health,
  'severity', severity,
  'currentVersion', current_version,
  'scheduleMinutes', schedule_minutes,
  'lookbackHours', lookback_hours,
  'thresholdCount', threshold_count,
  'suppressionMinutes', suppression_minutes,
  'maxAlertsPerRun', max_alerts_per_run,
  'consecutiveNoMatchRuns', consecutive_no_match_runs
);

alter table detection_rules drop constraint if exists detection_rules_record_projection_check;
alter table detection_rules add constraint detection_rules_record_projection_check check (
  record ? 'state' and record->>'state' = state and
  record ? 'health' and record->>'health' = health and
  record ? 'severity' and record->>'severity' = severity and
  record ? 'currentVersion' and (record->>'currentVersion')::integer = current_version and
  record ? 'scheduleMinutes' and (record->>'scheduleMinutes')::integer = schedule_minutes and
  record ? 'lookbackHours' and (record->>'lookbackHours')::integer = lookback_hours and
  record ? 'thresholdCount' and (record->>'thresholdCount')::integer = threshold_count and
  record ? 'suppressionMinutes' and (record->>'suppressionMinutes')::integer = suppression_minutes and
  record ? 'maxAlertsPerRun' and (record->>'maxAlertsPerRun')::integer = max_alerts_per_run and
  record ? 'consecutiveNoMatchRuns' and (record->>'consecutiveNoMatchRuns')::integer = consecutive_no_match_runs
);

update insider_incidents set record = record || jsonb_build_object(
  'status', status,
  'severity', severity,
  'truthState', truth_state
);

alter table insider_incidents drop constraint if exists insider_incidents_record_projection_check;
alter table insider_incidents add constraint insider_incidents_record_projection_check check (
  record ? 'status' and record->>'status' = status and
  record ? 'severity' and record->>'severity' = severity and
  record ? 'truthState' and record->>'truthState' = truth_state
);
