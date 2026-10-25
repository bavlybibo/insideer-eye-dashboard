import type { Sql } from "postgres";

import type { EntityScope } from "@/types/tenancy";
import type { ExplainableRiskAssessment, NormalizedTelemetryEvent, RuleMatch } from "@/types/insider-risk";
import type { RecordRow } from "@/repositories/postgres-insider-risk/record";
import type { DeviceTelemetryPageQuery } from "@/repositories/insider-risk.repository";

async function insertJsonRecord<T extends EntityScope>(
  sql: Sql,
  table: "detections" | "risk_assessments",
  id: string,
  scope: EntityScope,
  record: T,
) {
  if (table === "detections") {
    await sql`
      insert into detections (
        id, tenant_id, organization_id, environment_id, record
      ) values (
        ${id}, ${scope.tenantId}, ${scope.organizationId},
        ${scope.environmentId}, ${sql.json(record)}
      )
      on conflict (tenant_id, id) do nothing
    `;
    return;
  }

  await sql`
    insert into risk_assessments (
      id, tenant_id, organization_id, environment_id, record
    ) values (
      ${id}, ${scope.tenantId}, ${scope.organizationId},
      ${scope.environmentId}, ${sql.json(record)}
    )
    on conflict (tenant_id, id) do nothing
  `;
}

export async function insertTelemetryEvent(sql: Sql, event: NormalizedTelemetryEvent) {
  const rows = await sql<RecordRow[]>`
    insert into telemetry_events (
      id, tenant_id, organization_id, environment_id, event_type,
      occurred_at, truth_state, simulated_scenario_id, record
    ) values (
      ${event.eventId}, ${event.tenantId}, ${event.organizationId}, ${event.environmentId},
      ${event.eventType}, ${event.occurredAt}, ${event.truthState},
      ${event.simulatedScenarioId ?? null}, ${sql.json(event)}
    )
    on conflict (tenant_id, id) do nothing
    returning record
  `;
  await sql`
    insert into telemetry_processing_state (
      tenant_id, organization_id, environment_id, event_id, state, attempt_count, updated_at
    ) values (
      ${event.tenantId}, ${event.organizationId}, ${event.environmentId}, ${event.eventId},
      'pending', 0, now()
    )
    on conflict (tenant_id, event_id) do nothing
  `;

  await sql`
    insert into telemetry_processing_recovery_index (
      tenant_id, organization_id, environment_id, event_id, state, attempt_count, available_at, updated_at
    )
    select tenant_id, organization_id, environment_id, event_id, state, attempt_count, now(), now()
    from telemetry_processing_state
    where tenant_id=${event.tenantId} and organization_id=${event.organizationId}
      and environment_id=${event.environmentId} and event_id=${event.eventId}
      and state in ('pending','processing','retryable_failure','legacy_unknown')
    on conflict (tenant_id, event_id) do nothing
  `;

  if (rows[0]) {
    return { created: true, event: rows[0].record as NormalizedTelemetryEvent };
  }

  const existing = await sql<RecordRow[]>`
    select record from telemetry_events
    where tenant_id = ${event.tenantId} and id = ${event.eventId}
    limit 1
  `;
  return {
    created: false,
    event: (existing[0]?.record as NormalizedTelemetryEvent | undefined) ?? event,
  };
}

export async function getTelemetryEvent(sql: Sql, scope: EntityScope, eventId: string) {
  const rows = await sql<RecordRow[]>`
    select record from telemetry_events
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and id=${eventId}
    limit 1
  `;
  return (rows[0]?.record as NormalizedTelemetryEvent | undefined) ?? null;
}

export async function listTelemetryEvents(sql: Sql, scope: EntityScope, limit = 100) {
  const rows = await sql<RecordRow[]>`
    select record from telemetry_events
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
    order by occurred_at desc
    limit ${limit}
  `;
  return rows.map((row) => row.record as NormalizedTelemetryEvent);
}

type PagedRecordRow = RecordRow & { total: number | string };

export async function listTelemetryEventsForDevice(
  sql: Sql,
  scope: EntityScope,
  deviceId: string,
  query: DeviceTelemetryPageQuery,
) {
  const offset = (query.page - 1) * query.pageSize;
  const rows = await sql<PagedRecordRow[]>`
    select record, count(*) over() as total
    from telemetry_events
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and record->>'deviceId'=${deviceId}
      and event_type=any(${query.eventTypes}::text[])
    order by occurred_at desc, id desc
    limit ${query.pageSize} offset ${offset}
  `;
  return {
    events: rows.map((row) => row.record as NormalizedTelemetryEvent),
    total: Number(rows[0]?.total ?? 0),
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function listCurrentProcessesForDevice(
  sql: Sql,
  scope: EntityScope,
  deviceId: string,
  query: Pick<DeviceTelemetryPageQuery, "page" | "pageSize"> & { platform?: "linux" | "windows" },
) {
  const offset = (query.page - 1) * query.pageSize;
  const rows = await sql<PagedRecordRow[]>`
    with scoped as (
      select id, event_type, occurred_at, record,
        case when ${query.platform === "linux"} then
          case when record#>>'{metadata,providerIdentity}' = 'LINUX_AGENT'
            and record#>>'{metadata,processInstanceIdentity,schemaVersion}' = '2.0'
            and record#>>'{metadata,processInstanceIdentity,platform}' = 'linux'
            and record#>>'{metadata,processInstanceIdentity,provider}' = 'linux_procfs'
            and record#>>'{metadata,processInstanceIdentity,bootIdentity}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            and record#>>'{metadata,processInstanceIdentity,startIdentity,kind}' = 'proc_start_ticks'
            and record#>>'{metadata,processInstanceIdentity,startIdentity,value}' ~ '^[1-9][0-9]{0,19}$'
            and (length(record#>>'{metadata,processInstanceIdentity,startIdentity,value}') < 20 or record#>>'{metadata,processInstanceIdentity,startIdentity,value}' <= '18446744073709551615')
            and record#>>'{metadata,processInstanceIdentity,pid}' ~ '^[1-9][0-9]{0,9}$'
            and (length(record#>>'{metadata,processInstanceIdentity,pid}') < 10 or record#>>'{metadata,processInstanceIdentity,pid}' <= '4294967295')
            and record#>>'{metadata,processInstanceIdentity,pid}' = record#>>'{process,pid}'
          then record#>>'{metadata,processInstanceIdentity}' end
        else coalesce(
          nullif(record#>>'{process,entityId}', ''),
          nullif(record#>>'{entityIds,process}', ''),
          case
            when record#>>'{process,pid}' is not null then 'pid:' || (record#>>'{process,pid}')
          end
        ) end as process_key
      from telemetry_events
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and record->>'deviceId'=${deviceId}
        and event_type=any(${["process_start", "process_stop"]}::text[])
        and coalesce(record#>>'{process,name}', '') <> ''
    ), latest as (
      select distinct on (process_key) id, event_type, occurred_at, record
      from scoped
      where process_key is not null
      order by process_key, occurred_at desc, id desc
    ), active as (
      select id, occurred_at, record
      from latest
      where event_type='process_start'
    )
    select record, count(*) over() as total
    from active
    order by occurred_at desc, id desc
    limit ${query.pageSize} offset ${offset}
  `;
  return {
    events: rows.map((row) => row.record as NormalizedTelemetryEvent),
    total: Number(rows[0]?.total ?? 0),
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function createDetection(sql: Sql, detection: RuleMatch) {
  await insertJsonRecord(sql, "detections", detection.id, detection, detection);
  return detection;
}

export async function createRiskAssessment(sql: Sql, assessment: ExplainableRiskAssessment) {
  await insertJsonRecord(sql, "risk_assessments", assessment.id, assessment, assessment);
  return assessment;
}
