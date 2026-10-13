import assert from "node:assert/strict";
import test from "node:test";

import { detectionRuleFromRow } from "../../src/persistence/detection/rule-row.ts";
import { incidentFromRow } from "../../src/persistence/incidents/incident-row.ts";

const scope = { tenantId: "tenant_test", organizationId: "org_test", environmentId: "env_test" };

test("detection rule normalized columns override stale compatibility JSON", () => {
  const record = {
    ...scope,
    id: "rule_1",
    name: "stale",
    description: "",
    ownerId: "owner_1",
    state: "draft",
    health: "query_failing",
    severity: "low",
    currentVersion: 1,
    scheduleMinutes: 60,
    lookbackHours: 24,
    thresholdCount: 1,
    suppressionMinutes: 60,
    maxAlertsPerRun: 100,
    consecutiveNoMatchRuns: 0,
    query: { table: "telemetry_events", filters: [], limit: 100, timeRangeHours: 24 },
    mitreTechniques: [], mitreTactics: [], entityFields: [], deduplicationFields: [], exceptions: [], evidenceFields: [],
    lifecycleHistory: [], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const rule = detectionRuleFromRow({
    id: "rule_1", tenant_id: scope.tenantId, organization_id: scope.organizationId, environment_id: scope.environmentId,
    name: "normalized", description: "normalized description", owner_id: "owner_2", source_hunt_id: null,
    state: "enabled", health: "healthy", severity: "critical", current_version: 7, schedule_minutes: 15,
    lookback_hours: 12, threshold_count: 4, suppression_minutes: 30, max_alerts_per_run: 25,
    next_run_at: null, last_validated_at: null, last_validated_version: 7, last_backtest_at: null, last_backtest_version: 7,
    last_run_at: null, last_match_at: null, last_run_duration_ms: 20, last_run_row_count: 10, last_run_match_count: 4,
    consecutive_no_match_runs: 2, last_error: null, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-02-01T00:00:00.000Z", record,
  });
  assert.equal(rule.name, "normalized");
  assert.equal(rule.ownerId, "owner_2");
  assert.equal(rule.state, "enabled");
  assert.equal(rule.health, "healthy");
  assert.equal(rule.currentVersion, 7);
  assert.equal(rule.scheduleMinutes, 15);
});

test("incident normalized columns override stale compatibility JSON", () => {
  const record = {
    ...scope, id: "inc_1", status: "new", severity: "low", truthState: "simulated",
    title: "Incident", summary: "", category: "endpoint", source: "test", eventIds: [], evidenceCompleteness: 0,
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", version: 1,
  };
  const incident = incidentFromRow({
    id: "inc_1", tenant_id: scope.tenantId, organization_id: scope.organizationId, environment_id: scope.environmentId,
    status: "investigating", severity: "critical", related_user_id: "user_1", related_device_id: "device_1",
    truth_state: "provider_observed", updated_at: "2026-02-01T00:00:00.000Z", record,
  });
  assert.equal(incident.status, "investigating");
  assert.equal(incident.severity, "critical");
  assert.equal(incident.truthState, "provider_observed");
  assert.equal(incident.relatedUserId, "user_1");
  assert.equal(incident.relatedDeviceId, "device_1");
});
