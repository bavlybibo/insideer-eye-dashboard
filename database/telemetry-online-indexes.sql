-- Optional online tuning after migration 049. Run with the table owner in
-- autocommit mode, separately from transactional schema migrations.
-- Preserve the order of arrival during recovery of older observations.
-- RLS may defer the JSON device filter. Keep the scoped ordering usable before it.
CREATE INDEX CONCURRENTLY IF NOT EXISTS telemetry_scope_arrival_idx
  ON public.telemetry_events
    (tenant_id, organization_id, environment_id, created_at DESC, id DESC)
  WHERE truth_state <> 'simulated';

-- Match the Intelligence workspace's latest verified actor observation.
CREATE INDEX CONCURRENTLY IF NOT EXISTS telemetry_actor_observation_idx
  ON public.telemetry_events
    (tenant_id, organization_id, environment_id, (record->>'deviceId'), (record->>'userId'), occurred_at DESC)
  WHERE record->>'userId' IS NOT NULL
    AND record#>>'{metadata,actorAttribution}' IN ('kernel_audit_loginuid','native_audit_subject_sid')
    AND truth_state IN ('provider_observed','partial') AND record->>'simulatedScenarioId' IS NULL;
