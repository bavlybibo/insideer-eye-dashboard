import type { DetectionRule } from "@/types/detection-engineering";

export type DetectionRuleRow = {
  id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  name: string;
  description: string;
  owner_id: string;
  source_hunt_id: string | null;
  state: DetectionRule["state"];
  health: DetectionRule["health"];
  severity: DetectionRule["severity"];
  current_version: number;
  schedule_minutes: number;
  lookback_hours: number;
  threshold_count: number;
  suppression_minutes: number;
  max_alerts_per_run: number;
  next_run_at: string | Date | null;
  last_validated_at: string | Date | null;
  last_validated_version: number | null;
  last_backtest_at: string | Date | null;
  last_backtest_version: number | null;
  last_run_at: string | Date | null;
  last_match_at: string | Date | null;
  last_run_duration_ms: number | null;
  last_run_row_count: number | null;
  last_run_match_count: number | null;
  consecutive_no_match_runs: number;
  last_error: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  record: DetectionRule;
};

function iso(value: string | Date | null | undefined) {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function detectionRuleFromRow(row: DetectionRuleRow): DetectionRule {
  // JSON keeps nested config/history for backwards compatibility; operational truth comes from normalized columns.
  return {
    ...row.record,
    id: row.id,
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    name: row.name,
    description: row.description,
    ownerId: row.owner_id,
    sourceHuntId: row.source_hunt_id ?? undefined,
    state: row.state,
    health: row.health,
    severity: row.severity,
    currentVersion: Number(row.current_version),
    scheduleMinutes: Number(row.schedule_minutes),
    lookbackHours: Number(row.lookback_hours),
    thresholdCount: Number(row.threshold_count),
    suppressionMinutes: Number(row.suppression_minutes),
    maxAlertsPerRun: Number(row.max_alerts_per_run),
    nextRunAt: iso(row.next_run_at),
    lastValidatedAt: iso(row.last_validated_at),
    lastValidatedVersion: row.last_validated_version ?? undefined,
    lastBacktestAt: iso(row.last_backtest_at),
    lastBacktestVersion: row.last_backtest_version ?? undefined,
    lastRunAt: iso(row.last_run_at),
    lastMatchAt: iso(row.last_match_at),
    lastRunDurationMs: row.last_run_duration_ms ?? undefined,
    lastRunRowCount: row.last_run_row_count ?? undefined,
    lastRunMatchCount: row.last_run_match_count ?? undefined,
    consecutiveNoMatchRuns: Number(row.consecutive_no_match_runs),
    lastError: row.last_error ?? undefined,
    createdAt: iso(row.created_at)!,
    updatedAt: iso(row.updated_at)!,
  };
}

