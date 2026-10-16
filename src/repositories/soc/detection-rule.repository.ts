import "server-only";

import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { DetectionRule, DetectionRuleBacktest, DetectionRuleRun, DetectionRuleVersion } from "@/types/detection-engineering";
import type { EntityScope } from "@/types/tenancy";

import { detectionRuleFromRow, type DetectionRuleRow } from "@/persistence/detection/rule-row";

async function loadRuleTx(sql: Sql, scope: EntityScope, ruleId: string, lock = false) {
  const rows = lock
    ? await sql<DetectionRuleRow[]>`
        select id,tenant_id,organization_id,environment_id,name,description,owner_id,source_hunt_id,state,health,severity,
          current_version,schedule_minutes,lookback_hours,threshold_count,suppression_minutes,max_alerts_per_run,next_run_at,
          last_validated_at,last_validated_version,last_backtest_at,last_backtest_version,last_run_at,last_match_at,
          last_run_duration_ms,last_run_row_count,last_run_match_count,consecutive_no_match_runs,last_error,created_at,updated_at,record
        from detection_rules
        where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${ruleId}
        limit 1 for update
      `
    : await sql<DetectionRuleRow[]>`
        select id,tenant_id,organization_id,environment_id,name,description,owner_id,source_hunt_id,state,health,severity,
          current_version,schedule_minutes,lookback_hours,threshold_count,suppression_minutes,max_alerts_per_run,next_run_at,
          last_validated_at,last_validated_version,last_backtest_at,last_backtest_version,last_run_at,last_match_at,
          last_run_duration_ms,last_run_row_count,last_run_match_count,consecutive_no_match_runs,last_error,created_at,updated_at,record
        from detection_rules
        where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${ruleId}
        limit 1
      `;
  if (!rows[0]) throw new Error("Detection rule was not found in the current scope.");
  return detectionRuleFromRow(rows[0]);
}

async function syncScheduleIndexTx(sql: Sql, rule: DetectionRule) {
  await sql`
    insert into detection_rule_schedule_index (
      rule_id,tenant_id,organization_id,environment_id,state,rule_version,schedule_minutes,next_run_at,updated_at
    ) values (
      ${rule.id},${rule.tenantId},${rule.organizationId},${rule.environmentId},${rule.state},${rule.currentVersion},${rule.scheduleMinutes},${rule.nextRunAt ?? null},${rule.updatedAt}
    )
    on conflict (rule_id) do update set
      tenant_id=excluded.tenant_id,organization_id=excluded.organization_id,environment_id=excluded.environment_id,
      state=excluded.state,rule_version=excluded.rule_version,schedule_minutes=excluded.schedule_minutes,
      next_run_at=excluded.next_run_at,updated_at=excluded.updated_at
  `;
}

async function persistRuleTx(sql: Sql, rule: DetectionRule) {
  await sql`
    update detection_rules set
      name=${rule.name},description=${rule.description},owner_id=${rule.ownerId},source_hunt_id=${rule.sourceHuntId ?? null},
      state=${rule.state},health=${rule.health},severity=${rule.severity},current_version=${rule.currentVersion},
      schedule_minutes=${rule.scheduleMinutes},lookback_hours=${rule.lookbackHours},threshold_count=${rule.thresholdCount},
      suppression_minutes=${rule.suppressionMinutes},max_alerts_per_run=${rule.maxAlertsPerRun},next_run_at=${rule.nextRunAt ?? null},
      last_validated_at=${rule.lastValidatedAt ?? null},last_validated_version=${rule.lastValidatedVersion ?? null},
      last_backtest_at=${rule.lastBacktestAt ?? null},last_backtest_version=${rule.lastBacktestVersion ?? null},
      last_run_at=${rule.lastRunAt ?? null},last_match_at=${rule.lastMatchAt ?? null},last_run_duration_ms=${rule.lastRunDurationMs ?? null},
      last_run_row_count=${rule.lastRunRowCount ?? null},last_run_match_count=${rule.lastRunMatchCount ?? null},
      consecutive_no_match_runs=${rule.consecutiveNoMatchRuns},last_error=${rule.lastError ?? null},record=${sql.json(rule)},updated_at=${rule.updatedAt}
    where tenant_id=${rule.tenantId} and organization_id=${rule.organizationId} and environment_id=${rule.environmentId} and id=${rule.id}
  `;
  await syncScheduleIndexTx(sql, rule);
}

async function recordVersionTx(sql: Sql, rule: DetectionRule, actorId: string, changeSummary: string) {
  const record: DetectionRuleVersion = {
    tenantId: rule.tenantId,organizationId: rule.organizationId,environmentId: rule.environmentId,
    ruleId: rule.id,version: rule.currentVersion,state: rule.state,createdBy: actorId,changeSummary,snapshot: rule,createdAt: rule.updatedAt,
  };
  await sql`
    insert into detection_rule_versions (
      tenant_id,organization_id,environment_id,rule_id,version,state,created_by,change_summary,record,created_at
    ) values (
      ${rule.tenantId},${rule.organizationId},${rule.environmentId},${rule.id},${rule.currentVersion},${rule.state},${actorId},${changeSummary},${sql.json(record)},${record.createdAt}
    )
  `;
}

export type DetectionRuleTransaction = {
  load: (ruleId: string, lock?: boolean) => Promise<DetectionRule>;
  insert: (rule: DetectionRule, actorId: string, changeSummary: string) => Promise<void>;
  persist: (rule: DetectionRule) => Promise<void>;
  recordVersion: (rule: DetectionRule, actorId: string, changeSummary: string) => Promise<void>;
  insertBacktest: (record: DetectionRuleBacktest) => Promise<void>;
};

export async function withDetectionRuleTransaction<T>(scope: EntityScope, operation: (repository: DetectionRuleTransaction) => Promise<T>) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => operation({
    load: (ruleId, lock = false) => loadRuleTx(tx, scope, ruleId, lock),
    insert: async (rule, actorId, changeSummary) => {
      await tx`
        insert into detection_rules (
          id,tenant_id,organization_id,environment_id,name,description,owner_id,source_hunt_id,state,health,severity,current_version,
          schedule_minutes,lookback_hours,threshold_count,suppression_minutes,max_alerts_per_run,consecutive_no_match_runs,record,created_at,updated_at
        ) values (
          ${rule.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${rule.name},${rule.description},${actorId},${rule.sourceHuntId ?? null},
          ${rule.state},${rule.health},${rule.severity},${rule.currentVersion},${rule.scheduleMinutes},${rule.lookbackHours},${rule.thresholdCount},
          ${rule.suppressionMinutes},${rule.maxAlertsPerRun},${rule.consecutiveNoMatchRuns},${tx.json(rule)},${rule.createdAt},${rule.updatedAt}
        )
      `;
      await syncScheduleIndexTx(tx, rule);
      await recordVersionTx(tx, rule, actorId, changeSummary);
    },
    persist: (rule) => persistRuleTx(tx, rule),
    recordVersion: (rule, actorId, changeSummary) => recordVersionTx(tx, rule, actorId, changeSummary),
    insertBacktest: async (record) => {
      await tx`
        insert into detection_rule_backtests (
          id,tenant_id,organization_id,environment_id,rule_id,rule_version,actor_id,window_hours,raw_row_count,eligible_row_count,
          excluded_row_count,match_count,distinct_devices,distinct_users,duration_ms,volume_state,record,created_at
        ) values (
          ${record.id},${record.tenantId},${record.organizationId},${record.environmentId},${record.ruleId},${record.ruleVersion},${record.actorId},
          ${record.windowHours},${record.rawRowCount},${record.eligibleRowCount},${record.excludedRowCount},${record.matchCount},${record.distinctDevices},
          ${record.distinctUsers},${record.durationMs},${record.volumeState},${tx.json(record)},${record.createdAt}
        )
      `;
    },
  }));
}

export async function loadDetectionRule(scope: EntityScope, ruleId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => loadRuleTx(tx, scope, ruleId));
}

export async function listDetectionRuleRecords(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<DetectionRuleRow[]>`
      select id,tenant_id,organization_id,environment_id,name,description,owner_id,source_hunt_id,state,health,severity,
        current_version,schedule_minutes,lookback_hours,threshold_count,suppression_minutes,max_alerts_per_run,next_run_at,
        last_validated_at,last_validated_version,last_backtest_at,last_backtest_version,last_run_at,last_match_at,
        last_run_duration_ms,last_run_row_count,last_run_match_count,consecutive_no_match_runs,last_error,created_at,updated_at,record
      from detection_rules order by updated_at desc limit 500
    `;
    return rows.map(detectionRuleFromRow);
  });
}

export async function loadDetectionRuleDetailRecords(scope: EntityScope, ruleId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rule = await loadRuleTx(tx, scope, ruleId);
    const [versions, backtests, runs] = await Promise.all([
      tx<{ record: DetectionRuleVersion }[]>`select record from detection_rule_versions where rule_id=${ruleId} order by version desc limit 50`,
      tx<{ record: DetectionRuleBacktest }[]>`select record from detection_rule_backtests where rule_id=${ruleId} order by created_at desc limit 50`,
      tx<{ record: DetectionRuleRun }[]>`select record from detection_rule_runs where rule_id=${ruleId} order by started_at desc limit 50`,
    ]);
    return { rule, versions: versions.map((item) => item.record), backtests: backtests.map((item) => item.record), runs: runs.map((item) => item.record) };
  });
}

export async function loadDetectionEvidenceOverview(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const [backtests, runs] = await Promise.all([
      tx<{ record: DetectionRuleBacktest }[]>`select record from detection_rule_backtests order by created_at desc limit 30`,
      tx<{ record: DetectionRuleRun }[]>`select record from detection_rule_runs order by started_at desc limit 30`,
    ]);
    return { backtests: backtests.map((item) => item.record), runs: runs.map((item) => item.record) };
  });
}
