import "server-only";

import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { loadDetectionRule, withDetectionRuleTransaction } from "@/repositories/soc/detection-rule.repository";
import { getPostgresClient, getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { logEvent } from "@/lib/observability";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import { runHuntingQuery } from "@/services/agent-hunting.service";
import { detectionObservedAt, emissionFingerprint, evaluateDetectionRows, pickEvidence, suppressionFingerprint, validateDetectionRuleConfig } from "@/services/soc/detection-rule-shared";
import type { DetectionRule, DetectionRuleRun } from "@/types/detection-engineering";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

function jsonSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const DETECTION_RUN_LEASE_MINUTES = 30;

async function scopedRule(scope: EntityScope, ruleId: string) {
  try {
    return await loadDetectionRule(scope, ruleId);
  } catch {
    return undefined;
  }
}

async function claimDueRules(limit: number) {
  const sql = getPostgresSchedulerClient();
  const bounded = Math.max(1, Math.min(limit, 50));
  const claims = await sql.begin(async (tx) => {
    const rows = await tx<{
      tenant_id: string; organization_id: string; environment_id: string;
      rule_id: string; rule_version: number; schedule_minutes: number;
    }[]>`
      select tenant_id, organization_id, environment_id, rule_id, rule_version, schedule_minutes
      from detection_rule_schedule_index
      where state='enabled' and next_run_at <= now()
        and (lease_until is null or lease_until <= now())
      order by next_run_at asc
      limit ${bounded}
      for update skip locked
    `;
    const output: Array<typeof rows[number] & { claimedNextRunAt: string; leaseId: string }> = [];
    for (const row of rows) {
      const leaseId = createAgentControlPlaneId("detection_lease");
      const updated = await tx<{ claimed_next_run_at: string }[]>`
        update detection_rule_schedule_index
        set next_run_at=now() + (${row.schedule_minutes} * interval '1 minute'),
            lease_id=${leaseId},
            lease_until=now() + (${DETECTION_RUN_LEASE_MINUTES} * interval '1 minute'),
            last_claimed_at=now(), updated_at=now()
        where rule_id=${row.rule_id} and state='enabled'
          and rule_version=${row.rule_version}
          and (lease_until is null or lease_until <= now())
        returning next_run_at::text as claimed_next_run_at
      `;
      if (updated[0]) output.push({ ...row, claimedNextRunAt: updated[0].claimed_next_run_at, leaseId });
    }
    return output;
  });
  const rules: Array<{ rule: DetectionRule; leaseId: string }> = [];
  for (const claim of claims) {
    const scope = { tenantId: claim.tenant_id, organizationId: claim.organization_id, environmentId: claim.environment_id };
    const rule = await scopedRule(scope, claim.rule_id);
    if (rule?.state === "enabled" && rule.currentVersion === claim.rule_version) {
      rules.push({ rule: { ...rule, nextRunAt: claim.claimedNextRunAt }, leaseId: claim.leaseId });
    } else {
      await releaseScheduleLease(scope, claim.rule_id, claim.leaseId);
    }
  }
  return rules;
}

async function releaseScheduleLease(scope: EntityScope, ruleId: string, leaseId: string) {
  const sql = getPostgresSchedulerClient();
  await sql`
    update detection_rule_schedule_index
    set lease_id=null, lease_until=null, updated_at=now()
    where rule_id=${ruleId} and tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
      and lease_id=${leaseId}
  `;
}

async function executionLeaseStillValid(rule: DetectionRule, leaseId: string) {
  const sql = getPostgresSchedulerClient();
  const rows = await sql<{ present: number }[]>`
    select 1 as present from detection_rule_schedule_index
    where rule_id=${rule.id} and tenant_id=${rule.tenantId}
      and organization_id=${rule.organizationId} and environment_id=${rule.environmentId}
      and state='enabled' and rule_version=${rule.currentVersion}
      and lease_id=${leaseId} and lease_until > now()
    limit 1
  `;
  return Boolean(rows[0]);
}

async function shouldSuppress(rule: DetectionRule, fingerprint: string, now: string) {
  if (rule.suppressionMinutes <= 0) return false;
  const sql = getPostgresClient();
  return withRlsScope(sql, rule, async (tx) => {
    const rows = await tx<{ last_emitted_at: string }[]>`
      select last_emitted_at from detection_rule_emissions
      where tenant_id=${rule.tenantId} and rule_id=${rule.id} and fingerprint=${fingerprint}
      limit 1
    `;
    const last = rows[0]?.last_emitted_at;
    return Boolean(last && new Date(now).getTime() - new Date(last).getTime() < rule.suppressionMinutes * 60_000);
  });
}

async function rememberEmission(rule: DetectionRule, fingerprint: string, now: string, matchCount: number) {
  const sql = getPostgresClient();
  const record = { ruleId: rule.id, fingerprint, matchCount, lastEmittedAt: now };
  await withRlsScope(sql, rule, async (tx) => {
    await tx`
      insert into detection_rule_emissions (
        tenant_id, organization_id, environment_id, rule_id, fingerprint,
        first_emitted_at, last_emitted_at, occurrence_count, record
      ) values (
        ${rule.tenantId}, ${rule.organizationId}, ${rule.environmentId}, ${rule.id}, ${fingerprint},
        ${now}, ${now}, 1, ${tx.json(record)}
      )
      on conflict (tenant_id, rule_id, fingerprint) do update set
        last_emitted_at=excluded.last_emitted_at,
        occurrence_count=detection_rule_emissions.occurrence_count + 1,
        record=excluded.record
    `;
  });
}

async function emitDetection(rule: DetectionRule, group: ReturnType<typeof evaluateDetectionRows>["groups"][number], now: string) {
  const first = group.rows[0] ?? {};
  const fingerprint = emissionFingerprint(rule.id, group.key);
  const suppressionKey = suppressionFingerprint(rule.id, rule.currentVersion, group.key);
  if (await shouldSuppress(rule, suppressionKey, now)) return { emitted: false, suppressed: true };
  const event: NormalizedTelemetryEvent = {
    tenantId: rule.tenantId, organizationId: rule.organizationId, environmentId: rule.environmentId,
    eventId: createAgentControlPlaneId("rule_alert"), schemaVersion: "2.0", userId: group.userId,
    deviceId: group.deviceId, occurredAt: detectionObservedAt(first, now), ingestedAt: now,
    source: "insideer-eye-detection-engine", eventType: "alert_raised", severity: rule.severity,
    privacyClassification: "operational", truthState: "provider_observed",
    correlationId: createAgentControlPlaneId("rule_match"), confidence: 0.9,
    normalized: { category: "custom_detection", action: "custom_detection_match", outcome: "observed", kind: "detection", producer: "insideer-eye", dataset: rule.query.table },
    entityIds: {
      device: group.deviceId, user: group.userId,
      process: typeof first.ProcessEntityId === "string" ? first.ProcessEntityId : undefined,
      destination: typeof first.RemoteAddress === "string" ? first.RemoteAddress : undefined,
    },
    metadata: {
      alertFingerprint: fingerprint, alertTitle: rule.name,
      alertSummary: `${group.count} matching row(s) from ${rule.query.table}; rule version ${rule.currentVersion}.`,
      alertCategory: "custom_detection", detectionRuleId: rule.id, detectionRuleVersion: rule.currentVersion,
      detectionRuleHealth: rule.health, matchCount: group.count, evidenceEventIds: group.evidenceEventIds,
      evidence: pickEvidence(first, rule.evidenceFields), mitreTechniques: rule.mitreTechniques,
      mitreTactics: rule.mitreTactics, derivedFromProviderObservedEvidence: true,
    },
  };
  await getInsiderRiskRepository().insertTelemetryEvent(event);
  await rememberEmission(rule, suppressionKey, now, group.count);
  return { emitted: true, suppressed: false };
}

async function createRun(rule: DetectionRule, run: DetectionRuleRun) {
  const sql = getPostgresClient();
  await withRlsScope(sql, rule, async (tx) => {
    await tx`
      insert into detection_rule_runs (
        id, tenant_id, organization_id, environment_id, rule_id, rule_version, state,
        raw_row_count, eligible_row_count, match_count, emitted_count, suppressed_count,
        duration_ms, record, started_at
      ) values (
        ${run.id}, ${rule.tenantId}, ${rule.organizationId}, ${rule.environmentId},
        ${rule.id}, ${rule.currentVersion}, 'running', 0, 0, 0, 0, 0, 0,
        ${tx.json(jsonSafe(run))}, ${run.startedAt}
      )
    `;
  });
}

async function persistRun(rule: DetectionRule, run: DetectionRuleRun) {
  const sql = getPostgresClient();
  await withRlsScope(sql, rule, async (tx) => {
    await tx`
      update detection_rule_runs set
        state=${run.state}, raw_row_count=${run.rawRowCount}, eligible_row_count=${run.eligibleRowCount},
        match_count=${run.matchCount}, emitted_count=${run.emittedCount}, suppressed_count=${run.suppressedCount},
        duration_ms=${run.durationMs}, error=${run.error ?? null}, record=${tx.json(jsonSafe(run))},
        finished_at=${run.finishedAt ?? null}
      where tenant_id=${rule.tenantId} and rule_id=${rule.id} and id=${run.id}
    `;
  });
}

async function currentExecutable(rule: DetectionRule) {
  const current = await scopedRule(rule, rule.id);
  return Boolean(current && current.state === "enabled" && current.currentVersion === rule.currentVersion);
}

async function persistRuntimeIfCurrent(rule: DetectionRule, build: (current: DetectionRule) => DetectionRule) {
  return withDetectionRuleTransaction(rule, async (repository) => {
    const current = await repository.load(rule.id, true);
    if (current.currentVersion !== rule.currentVersion || current.state !== "enabled") return false;
    await repository.persist(build(current));
    return true;
  });
}

async function executeRule(rule: DetectionRule, leaseId: string) {
  const startedAt = new Date().toISOString();
  const run: DetectionRuleRun = {
    tenantId: rule.tenantId, organizationId: rule.organizationId, environmentId: rule.environmentId,
    id: createAgentControlPlaneId("detection_run"), ruleId: rule.id, ruleVersion: rule.currentVersion,
    state: "running", rawRowCount: 0, eligibleRowCount: 0, matchCount: 0,
    emittedCount: 0, suppressedCount: 0, durationMs: 0, startedAt,
  };
  await createRun(rule, run);
  const started = Date.now();
  try {
    validateDetectionRuleConfig(rule);
    const hunt = await runHuntingQuery(rule, { ...rule.query, timeRangeHours: rule.lookbackHours }, "system:soc-scheduler", createAgentControlPlaneId("scheduled_detection"), rule.sourceHuntId, "system");
    if (hunt.coverage.completeness !== "complete") throw new Error(`HUNT_QUERY_INCOMPLETE: scheduled detection requires complete declared coverage (${hunt.coverage.reasons.join(", ")}).`);
    const evaluation = evaluateDetectionRows(rule, hunt.rows);
    const finishedAt = new Date().toISOString();
    if (!(await currentExecutable(rule)) || !(await executionLeaseStillValid(rule, leaseId))) {
      const discarded = { ...run, state: "failed" as const, rawRowCount: evaluation.rawRowCount, eligibleRowCount: evaluation.eligibleRowCount, matchCount: evaluation.matchCount, durationMs: Math.max(0, Date.now() - started), error: "Rule changed, was disabled, or its execution lease expired; generated output was discarded.", finishedAt };
      await persistRun(rule, discarded);
      return discarded;
    }
    if (evaluation.excessive) {
      const durationMs = Math.max(0, Date.now() - started);
      const failedSafeRun = { ...run, state: "completed" as const, rawRowCount: evaluation.rawRowCount, eligibleRowCount: evaluation.eligibleRowCount, matchCount: evaluation.matchCount, durationMs, finishedAt };
      await persistRun(rule, failedSafeRun);
      await persistRuntimeIfCurrent(rule, (current) => ({
        ...current, state: "disabled", health: "excessive_volume", nextRunAt: undefined,
        lastRunAt: finishedAt, lastRunDurationMs: durationMs, lastRunRowCount: evaluation.rawRowCount,
        lastRunMatchCount: evaluation.matchCount, lastError: `Safety cap blocked ${evaluation.matchCount} alert groups; maximum is ${rule.maxAlertsPerRun}. Rule auto-disabled.`, updatedAt: finishedAt,
      }));
      await auditAgentControlPlaneEvent({
        ...rule, type: "soc.detection_rule.auto_disabled_volume", actorId: "system:soc-scheduler", actorType: "system",
        targetId: rule.id, correlationId: run.id, outcome: "success", details: { matchCount: evaluation.matchCount, maxAlertsPerRun: rule.maxAlertsPerRun },
      });
      return failedSafeRun;
    }
    let emittedCount = 0;
    let suppressedCount = 0;
    let cancelledDuringEmission = false;
    for (const group of evaluation.groups) {
      if (!(await executionLeaseStillValid(rule, leaseId))) {
        cancelledDuringEmission = true;
        break;
      }
      const result = await emitDetection(rule, group, finishedAt);
      if (result.emitted) emittedCount += 1;
      if (result.suppressed) suppressedCount += 1;
    }
    const durationMs = Math.max(0, Date.now() - started);
    if (cancelledDuringEmission) {
      const cancelled: DetectionRuleRun = {
        ...run, state: "failed", rawRowCount: evaluation.rawRowCount, eligibleRowCount: evaluation.eligibleRowCount,
        matchCount: evaluation.matchCount, emittedCount, suppressedCount, durationMs,
        error: "Rule changed, was disabled, or its execution lease expired during alert emission; remaining output was discarded.", finishedAt,
      };
      await persistRun(rule, cancelled);
      return cancelled;
    }
    const completed: DetectionRuleRun = {
      ...run, state: "completed", rawRowCount: evaluation.rawRowCount, eligibleRowCount: evaluation.eligibleRowCount,
      matchCount: evaluation.matchCount, emittedCount, suppressedCount, durationMs, finishedAt,
    };
    await persistRun(rule, completed);
    const health: DetectionRule["health"] = evaluation.rawRowCount === 0 ? "no_data" : evaluation.matchCount === 0 ? "never_triggered" : "healthy";
    await persistRuntimeIfCurrent(rule, (current) => ({
      ...current, health, nextRunAt: rule.nextRunAt, lastRunAt: finishedAt,
      lastMatchAt: evaluation.matchCount ? finishedAt : current.lastMatchAt, lastRunDurationMs: durationMs,
      lastRunRowCount: evaluation.rawRowCount, lastRunMatchCount: evaluation.matchCount,
      consecutiveNoMatchRuns: evaluation.matchCount ? 0 : current.consecutiveNoMatchRuns + 1,
      lastError: undefined, updatedAt: finishedAt,
    }));
    return completed;
  } catch (error) {
    const finishedAt = new Date().toISOString();
    const message = error instanceof Error ? error.message.slice(0, 1200) : "Detection rule execution failed.";
    const failed: DetectionRuleRun = { ...run, state: "failed", error: message, durationMs: Math.max(0, Date.now() - started), finishedAt };
    await persistRun(rule, failed);
    await persistRuntimeIfCurrent(rule, (current) => ({ ...current, health: "query_failing", lastRunAt: finishedAt, lastRunDurationMs: failed.durationMs, lastError: message, nextRunAt: rule.nextRunAt, updatedAt: finishedAt }));
    return failed;
  }
}

export async function runDueDetectionRules(limit = 20) {
  const claims = await claimDueRules(limit);
  const results: DetectionRuleRun[] = [];
  for (const claim of claims) {
    try {
      results.push(await executeRule(claim.rule, claim.leaseId));
    } finally {
      try {
        await releaseScheduleLease(claim.rule, claim.rule.id, claim.leaseId);
      } catch (error) {
        logEvent("error", "detection.execution_lease_release_failed", { ruleId: claim.rule.id, error });
      }
    }
  }
  return { observedAt: new Date().toISOString(), due: claims.length, results };
}
