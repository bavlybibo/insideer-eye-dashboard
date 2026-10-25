import type { Sql } from "postgres";

import { normalizeTelemetryLeaseMs, telemetryRecoveryDelayMs } from "@/domain/truth/telemetry-processing";
import type { EntityScope } from "@/types/tenancy";
import type { TelemetryProcessingRecord, TelemetryProcessingState } from "@/types/insider-risk";

type ProcessingRow = {
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  event_id: string;
  state: TelemetryProcessingState;
  attempt_count: number;
  last_error_code: string | null;
  last_error_detail: string | null;
  last_attempt_at: string | null;
  processed_at: string | null;
  processing_token: string | null;
  processing_lease_until: string | null;
  updated_at: string;
};

function processingRecord(row: ProcessingRow): TelemetryProcessingRecord {
  return {
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    eventId: row.event_id,
    state: row.state,
    attemptCount: Number(row.attempt_count),
    lastErrorCode: row.last_error_code ?? undefined,
    lastErrorDetail: row.last_error_detail ?? undefined,
    lastAttemptAt: row.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : undefined,
    processedAt: row.processed_at ? new Date(row.processed_at).toISOString() : undefined,
    processingToken: row.processing_token ?? undefined,
    processingLeaseUntil: row.processing_lease_until ? new Date(row.processing_lease_until).toISOString() : undefined,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function getTelemetryProcessingState(sql: Sql, scope: EntityScope, eventId: string) {
  const rows = await sql<ProcessingRow[]>`
    select tenant_id, organization_id, environment_id, event_id, state, attempt_count,
      last_error_code, last_error_detail, last_attempt_at, processed_at, processing_token,
      processing_lease_until, updated_at
    from telemetry_processing_state
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and event_id=${eventId}
    limit 1
  `;
  return rows[0] ? processingRecord(rows[0]) : null;
}

async function syncRecoveryRoute(sql: Sql, row: ProcessingRow, delayMs: number) {
  await sql`
    insert into telemetry_processing_recovery_index (
      tenant_id, organization_id, environment_id, event_id, state, attempt_count,
      available_at, lease_id, lease_until, updated_at
    ) values (
      ${row.tenant_id}, ${row.organization_id}, ${row.environment_id}, ${row.event_id},
      ${row.state}, ${Number(row.attempt_count)}, now() + (${delayMs} * interval '1 millisecond'), ${row.processing_token},
      ${row.processing_lease_until}, now()
    )
    on conflict (tenant_id, event_id) do update set
      organization_id=excluded.organization_id, environment_id=excluded.environment_id,
      state=excluded.state, attempt_count=excluded.attempt_count,
      available_at=excluded.available_at, lease_id=excluded.lease_id,
      lease_until=excluded.lease_until, updated_at=excluded.updated_at
  `;
}

export async function claimTelemetryProcessing(
  sql: Sql,
  scope: EntityScope,
  eventId: string,
  input: { token: string; leaseMs: number },
) {
  const leaseMs = normalizeTelemetryLeaseMs(input.leaseMs);
  const rows = await sql<ProcessingRow[]>`
    update telemetry_processing_state set
      state='processing', processing_token=${input.token},
      processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'),
      attempt_count=attempt_count + 1, last_attempt_at=now(),
      last_error_code=null, last_error_detail=null, updated_at=now()
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and event_id=${eventId}
      and (
        state in ('pending','retryable_failure','legacy_unknown')
        or (state='processing' and (processing_token is null or processing_lease_until is null or processing_lease_until <= now()))
      )
    returning tenant_id, organization_id, environment_id, event_id, state, attempt_count,
      last_error_code, last_error_detail, last_attempt_at, processed_at, processing_token,
      processing_lease_until, updated_at
  `;
  if (rows[0]) {
    await sql`
      update telemetry_processing_recovery_index set
        state='processing', attempt_count=${Number(rows[0].attempt_count)}, updated_at=now()
      where tenant_id=${scope.tenantId} and event_id=${eventId}
    `;
    return { acquired: true, record: processingRecord(rows[0]) };
  }
  const current = await getTelemetryProcessingState(sql, scope, eventId);
  if (!current) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
  return { acquired: false, record: current };
}

export async function renewTelemetryProcessingLease(
  sql: Sql,
  scope: EntityScope,
  eventId: string,
  input: { token: string; leaseMs: number },
) {
  const leaseMs = normalizeTelemetryLeaseMs(input.leaseMs);
  const rows = await sql<ProcessingRow[]>`
    update telemetry_processing_state set
      processing_lease_until=now() + (${leaseMs} * interval '1 millisecond'), updated_at=now()
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${input.token}
    returning tenant_id, organization_id, environment_id, event_id, state, attempt_count,
      last_error_code, last_error_detail, last_attempt_at, processed_at, processing_token,
      processing_lease_until, updated_at
  `;
  if (rows[0]) return { renewed: true, record: processingRecord(rows[0]) };
  const current = await getTelemetryProcessingState(sql, scope, eventId);
  if (!current) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
  return { renewed: false, record: current };
}

export async function markTelemetryProcessingSucceeded(
  sql: Sql,
  scope: EntityScope,
  eventId: string,
  input: { token: string; processedAt: string },
) {
  const rows = await sql<ProcessingRow[]>`
    update telemetry_processing_state set
      state='processed', processed_at=${input.processedAt}, processing_token=null,
      processing_lease_until=null, last_error_code=null, last_error_detail=null, updated_at=now()
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${input.token}
    returning tenant_id, organization_id, environment_id, event_id, state, attempt_count,
      last_error_code, last_error_detail, last_attempt_at, processed_at, processing_token,
      processing_lease_until, updated_at
  `;
  if (rows[0]) {
    await sql`delete from telemetry_processing_recovery_index where tenant_id=${scope.tenantId} and event_id=${eventId}`;
    return { updated: true, record: processingRecord(rows[0]) };
  }
  const current = await getTelemetryProcessingState(sql, scope, eventId);
  if (!current) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
  return { updated: false, record: current };
}

export async function markTelemetryProcessingRetryableFailure(
  sql: Sql,
  scope: EntityScope,
  eventId: string,
  input: { token: string; errorCode: string; errorDetail: string },
) {
  const rows = await sql<ProcessingRow[]>`
    update telemetry_processing_state set
      state='retryable_failure', processing_token=null, processing_lease_until=null,
      last_error_code=${input.errorCode}, last_error_detail=${input.errorDetail}, updated_at=now()
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and event_id=${eventId}
      and state='processing' and processing_token=${input.token}
    returning tenant_id, organization_id, environment_id, event_id, state, attempt_count,
      last_error_code, last_error_detail, last_attempt_at, processed_at, processing_token,
      processing_lease_until, updated_at
  `;
  if (rows[0]) {
    const delayMs = telemetryRecoveryDelayMs("retryable_failure", Number(rows[0].attempt_count));
    await syncRecoveryRoute(sql, rows[0], delayMs);
    return { updated: true, record: processingRecord(rows[0]) };
  }
  const current = await getTelemetryProcessingState(sql, scope, eventId);
  if (!current) throw new Error(`Telemetry processing ledger is missing for event ${eventId}.`);
  return { updated: false, record: current };
}
