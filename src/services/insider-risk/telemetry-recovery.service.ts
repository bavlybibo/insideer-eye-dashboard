import "server-only";

import { randomUUID } from "node:crypto";

import { getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { recoverTelemetryEvent } from "@/services/insider-risk/ingestion.service";
import type { EntityScope } from "@/types/tenancy";

const LEASE_MS = 5 * 60_000;
const RELEASE_DELAY_MS = 60_000;

type RecoveryLease = EntityScope & {
  eventId: string;
  leaseId: string;
  state: "pending" | "processing" | "retryable_failure" | "legacy_unknown";
  attemptCount: number;
};

async function claimTelemetryRecoveryWork(limit: number): Promise<RecoveryLease[]> {
  const sql = getPostgresSchedulerClient();
  const leaseId = `telemetry_recovery_${randomUUID().replaceAll("-", "")}`;
  return sql.begin(async (tx) => {
    const rows = await tx<{
      tenant_id: string; organization_id: string; environment_id: string; event_id: string;
      state: RecoveryLease["state"]; attempt_count: number;
    }[]>`
      select tenant_id,organization_id,environment_id,event_id,state,attempt_count
      from telemetry_processing_recovery_index
      where available_at <= now() and (lease_until is null or lease_until < now())
      order by available_at asc, updated_at asc, event_id asc
      for update skip locked limit ${limit}
    `;
    for (const row of rows) {
      await tx`
        update telemetry_processing_recovery_index set
          lease_id=${leaseId}, lease_until=now() + (${LEASE_MS} * interval '1 millisecond'),
          last_claimed_at=now(), updated_at=now()
        where tenant_id=${row.tenant_id} and event_id=${row.event_id}
      `;
    }
    return rows.map((row) => ({
      tenantId: row.tenant_id,
      organizationId: row.organization_id,
      environmentId: row.environment_id,
      eventId: row.event_id,
      leaseId,
      state: row.state,
      attemptCount: Number(row.attempt_count),
    }));
  }) as Promise<RecoveryLease[]>;
}

async function deferLease(lease: RecoveryLease) {
  const sql = getPostgresSchedulerClient();
  await sql`
    update telemetry_processing_recovery_index set
      lease_id=null, lease_until=null,
      available_at=greatest(available_at, now() + (${RELEASE_DELAY_MS} * interval '1 millisecond')), updated_at=now()
    where tenant_id=${lease.tenantId} and event_id=${lease.eventId} and lease_id=${lease.leaseId}
  `;
}

export async function runTelemetryRecovery(limit = 20) {
  const leases = await claimTelemetryRecoveryWork(Math.min(50, Math.max(1, limit)));
  const results: Array<{
    eventId: string; ok: boolean; recovered?: boolean; error?: string; observabilityWarning?: string;
  }> = [];
  for (const lease of leases) {
    const scope = {
      tenantId: lease.tenantId,
      organizationId: lease.organizationId,
      environmentId: lease.environmentId,
    };
    try {
      const result = await recoverTelemetryEvent(scope, lease.eventId);
      if (result.processingDeferred) await deferLease(lease);
      let observabilityWarning: string | undefined;
      if (result.recovered) {
        try {
          await recordSecurityAuditEvent({
            ...scope,
            type: "telemetry.recovery.worker_succeeded",
            actorId: "system:telemetry-recovery",
            actorType: "system",
            targetId: lease.eventId,
            correlationId: `telemetry-recovery:${lease.eventId}`,
            outcome: "success",
            idempotencyKey: `telemetry-recovery-worker:${lease.tenantId}:${lease.eventId}`,
            details: { priorState: lease.state, attemptCountAtClaim: lease.attemptCount },
          });
        } catch {
          // Recovery truth is already durably committed by recoverTelemetryEvent.
          // A secondary health/audit metric failure must not reclassify that recovery as failed.
          observabilityWarning = "Recovery completed, but the worker-success observability event was not recorded.";
        }
      }
      results.push({
        eventId: lease.eventId, ok: true, recovered: result.recovered,
        ...(observabilityWarning ? { observabilityWarning } : {}),
      });
    } catch (error) {
      await deferLease(lease).catch(() => undefined);
      results.push({
        eventId: lease.eventId,
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 500) : "Telemetry recovery failed.",
      });
    }
  }
  return { claimed: leases.length, results };
}
