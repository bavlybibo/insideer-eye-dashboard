import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { getRuntimeReadinessEvidence } from "@/platform/runtime/readiness";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { listSavedHunts } from "@/services/agent-hunting.service";
import { listHuntingSchedules } from "@/services/soc/scheduled-hunt.service";
import { getSocSloSnapshot } from "@/services/soc/slo.service";
import { getUpdateRingFleet } from "@/services/soc/update-ring.service";
import { listGaEvidence } from "@/services/soc/ga-evidence.service";
import type { EntityScope } from "@/types/tenancy";

export async function getPlatformHealth(scope: EntityScope, actorId: string) {
  const sql = getPostgresClient();
  const [
    slo, schedules, updateRings, evidence, savedHunts, exportRows,
    processingRows, recoveryRoutingRows, recoveryAuditRows, runtimeEvidence,
  ] = await Promise.all([
    getSocSloSnapshot(scope, 1440),
    listHuntingSchedules(scope, actorId),
    getUpdateRingFleet(scope),
    listGaEvidence(scope),
    listSavedHunts(scope, actorId),
    withRlsScope(sql, scope, (tx) => tx<{
      id: string; resource_type: string; export_format: string; row_count: number;
      actor_id: string; sha256: string; generated_at: string;
    }[]>`select id,resource_type,export_format,row_count,actor_id,sha256,generated_at from soc_export_receipts order by generated_at desc limit 30`),
    withRlsScope(sql, scope, (tx) => tx<{ state: string; count: number; oldest_updated_at: string | null; attempts: number }[]>`
      select state, count(*)::int as count, min(updated_at) as oldest_updated_at,
        coalesce(sum(attempt_count),0)::int as attempts
      from telemetry_processing_state group by state order by state
    `),
    withRlsScope(sql, scope, (tx) => tx<{
      due: number; leased: number; expired_leases: number; oldest_available_at: string | null;
    }[]>`
      select
        count(*) filter (where available_at <= now())::int as due,
        count(*) filter (where lease_until > now())::int as leased,
        count(*) filter (where lease_id is not null and lease_until < now())::int as expired_leases,
        min(available_at) as oldest_available_at
      from telemetry_processing_recovery_index
    `),
    withRlsScope(sql, scope, (tx) => tx<{ count: number; last_success_at: string | null }[]>`
      select count(*)::int as count, max(occurred_at) as last_success_at
      from security_audit_events where event_type='telemetry.recovery.worker_succeeded'
    `),
    getRuntimeReadinessEvidence({ recordHeartbeat: true }),
  ]);

  const processingByState = Object.fromEntries(processingRows.map((row) => [row.state, Number(row.count)])) as Record<string, number>;
  const activeProcessingBacklog = (processingByState.pending ?? 0) + (processingByState.processing ?? 0) + (processingByState.retryable_failure ?? 0);
  const legacyUnknownProcessing = processingByState.legacy_unknown ?? 0;
  const recoveryRouting = recoveryRoutingRows[0] ?? { due: 0, leased: 0, expired_leases: 0, oldest_available_at: null };
  const recoveryAudit = recoveryAuditRows[0] ?? { count: 0, last_success_at: null };
  const recoveryAttempts = processingRows.reduce((sum, row) => sum + Number(row.attempts ?? 0), 0);

  const lastScale = evidence.scaleRuns[0];
  const lastPassedDrills = new Set(
    evidence.drills
      .filter((item) => item.state === "passed")
      .map((item) => item.drillType),
  );
  const readinessChecks = [
    {
      id: "production-runtime",
      label: "Production runtime evidence",
      state: runtimeEvidence.status === "ready" ? "ready" : "blocked",
      detail: runtimeEvidence.status === "ready"
        ? `${runtimeEvidence.database.role} · ${runtimeEvidence.instances.observed}/${runtimeEvidence.instances.expected} instance(s) · ${runtimeEvidence.ha.topology}.`
        : runtimeEvidence.checks.filter((item) => item.state === "blocked").map((item) => item.detail).join(" ") || "Runtime readiness is blocked.",
    },
    {
      id: "telemetry-processing",
      label: "Telemetry processing completeness",
      state: activeProcessingBacklog > 0 ? "attention" : legacyUnknownProcessing > 0 ? "attention" : "ready",
      detail: activeProcessingBacklog > 0
        ? `${activeProcessingBacklog} retained event(s) are pending, processing, or retryable after downstream work.`
        : legacyUnknownProcessing > 0
          ? `${legacyUnknownProcessing} pre-Phase-0 retained event(s) have unknown historical processing state.`
          : "No retained incomplete telemetry-processing records are currently visible in this scope.",
    },
    {
      id: "realtime",
      label: "Realtime SOC stream",
      state: "ready",
      detail: "Authenticated SSE cursor endpoint enabled.",
    },
    {
      id: "scheduled-hunts",
      label: "Scheduled hunts",
      state: schedules.length ? "ready" : "attention",
      detail: schedules.length
        ? `${schedules.filter((item) => item.state === "enabled").length} enabled schedule(s).`
        : "Create at least one scheduled hunt and configure the scheduler token.",
    },
    {
      id: "exports",
      label: "Bounded exports",
      state: exportRows.length ? "ready" : "attention",
      detail: exportRows.length
        ? `${exportRows.length} retained export receipt(s).`
        : "Generate at least one governed CSV or JSON export.",
    },
    {
      id: "update-rings",
      label: "Update-ring visibility",
      state: updateRings.drifted ? "attention" : "ready",
      detail: `${updateRings.aligned} aligned · ${updateRings.drifted} desired-state drift.`,
    },
    {
      id: "slo",
      label: "Performance / SLO",
      state: slo.overallState === "healthy" ? "ready" : slo.overallState === "degraded" ? "attention" : "blocked",
      detail: `24h SLO state: ${slo.overallState}.`,
    },
    {
      id: "scale",
      label: "Long-running scale evidence",
      state: lastScale?.state === "passed" ? "ready" : "attention",
      detail: lastScale
        ? `${lastScale.durationSeconds}s · ${lastScale.sampleCount} samples · ${lastScale.failureCount} failures.`
        : "No retained scale/soak receipt yet.",
    },
    {
      id: "recovery",
      label: "Failure / recovery drills",
      state: lastPassedDrills.size >= 3 ? "ready" : "attention",
      detail: `${lastPassedDrills.size}/4 drill classes have a retained passing receipt.`,
    },
    {
      id: "accessibility",
      label: "Accessibility baseline",
      state: "ready",
      detail: "Skip link, focus-visible, reduced-motion, live-region and semantic navigation baseline enabled.",
    },
  ] as const;

  return {
    generatedAt: new Date().toISOString(),
    slo,
    schedules,
    updateRings,
    evidence,
    savedHunts,
    runtimeEvidence,
    telemetryProcessing: {
      states: processingByState,
      activeBacklog: activeProcessingBacklog,
      legacyUnknown: legacyUnknownProcessing,
      oldestByState: Object.fromEntries(processingRows.map((row) => [row.state, row.oldest_updated_at])),
      recovery: {
        due: Number(recoveryRouting.due),
        leased: Number(recoveryRouting.leased),
        expiredLeases: Number(recoveryRouting.expired_leases),
        oldestAvailableAt: recoveryRouting.oldest_available_at,
        attempts: recoveryAttempts,
        recoveredCount: Number(recoveryAudit.count),
        lastSuccessfulRecoveryAt: recoveryAudit.last_success_at,
        permanentRejections: processingByState.permanent_rejection ?? 0,
      },
    },
    exports: exportRows.map((row) => ({
      id: row.id,
      resource: row.resource_type,
      format: row.export_format,
      rowCount: row.row_count,
      actorId: row.actor_id,
      sha256: row.sha256,
      generatedAt: row.generated_at,
    })),
    readinessChecks,
    summary: {
      ready: readinessChecks.filter((item) => item.state === "ready").length,
      attention: readinessChecks.filter((item) => item.state === "attention").length,
      blocked: readinessChecks.filter((item) => item.state === "blocked").length,
      total: readinessChecks.length,
    },
  };
}
