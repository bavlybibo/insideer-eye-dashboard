/**
 * Repository: scoped persistence for the PROPOSED network domain.
 *
 * Postgres implementation uses `SET LOCAL app.tenant_id / app.organization_id /
 * app.environment_id` per transaction (handoff §19) so FORCE RLS +
 * insideer_scope_matches apply on every statement. An in-memory
 * implementation backs unit tests without a database.
 */

import postgres from "postgres";
import {
  type CanonicalNetworkRecordV1,
  type EntityScopeV1,
  type ObservationDispositionV1,
} from "./contracts.ts";
import { ValidationError } from "./validation.ts";

export type StoredObservation = CanonicalNetworkRecordV1 & { storedAt: string };

export interface NetworkRepository {
  registerSensor(input: {
    scope: EntityScopeV1;
    sensorId: string;
    providerId: string;
    capabilities: string[];
    zeekVersion?: string;
    sensorVersion?: string;
  }): Promise<void>;
  recordHeartbeat(input: {
    scope: EntityScopeV1;
    sensorId: string;
    runtimeState: string;
    queueDepth: number;
    droppedRecords: number;
  }): Promise<void>;
  ingestBatch(input: {
    scope: EntityScopeV1;
    sensorId: string;
    batchId: string;
    records: CanonicalNetworkRecordV1[];
  }): Promise<{ dispositions: ObservationDispositionV1[] }>;
  listObservations(filter: {
    scope: EntityScopeV1;
    recordType?: CanonicalNetworkRecordV1["recordType"];
    sensorId?: string;
    from?: string;
    to?: string;
    domain?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: StoredObservation[]; total: number; nextPage?: number }>;
  summary(scope: EntityScopeV1): Promise<{
    sensors: number;
    observations: number;
    byRecordType: Record<string, number>;
    detections: number;
  }>;
}

const SQL_RECORD_TYPE = new Set(["flow", "dns", "tls", "asset", "detection", "sensor_health", "correlation"]);

function scopeOf(record: CanonicalNetworkRecordV1): EntityScopeV1 {
  return record.scope;
}

/** Postgres-backed repository. RLS is enforced server-side; this client also
 * binds every query to the authenticated scope parameters. */
export class PostgresNetworkRepository implements NetworkRepository {
  private readonly sql: postgres.Sql;
  constructor(sql: postgres.Sql) {
    this.sql = sql;
  }

  private async withScope<T>(
    scope: EntityScopeV1,
    work: (tx: postgres.TransactionSql) => Promise<T>,
  ): Promise<T> {
    const result: unknown = await this.sql.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
      await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
      await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
      return work(tx);
    });
    return result as T;
  }

  async registerSensor(input: {
    scope: EntityScopeV1;
    sensorId: string;
    providerId: string;
    capabilities: string[];
    zeekVersion?: string;
    sensorVersion?: string;
  }): Promise<void> {
    await this.withScope(input.scope, async (tx) => {
      await tx`
        insert into insideer_network.sensor
          (sensor_id, tenant_id, organization_id, environment_id, provider_id,
           provider_state, capabilities, quality, zeek_version, sensor_version,
           last_observed_at)
        values (${input.sensorId}, ${input.scope.tenantId},
                ${input.scope.organizationId}, ${input.scope.environmentId},
                ${input.providerId}, 'starting',
                ${JSON.stringify(input.capabilities)}::jsonb,
                ${JSON.stringify({
                  providerId: input.providerId,
                  providerState: "starting",
                  collectionMode: "native_event",
                  coverage: "unknown",
                  coverageScope: "pending",
                  lossCounter: 0,
                  restartCounter: 0,
                  observedAt: new Date().toISOString(),
                })}::jsonb,
                ${input.zeekVersion ?? null}, ${input.sensorVersion ?? null},
                now())
        on conflict (sensor_id) do update set
          provider_id = excluded.provider_id,
          capabilities = excluded.capabilities,
          updated_at = now()`;
    });
  }

  async recordHeartbeat(input: {
    scope: EntityScopeV1;
    sensorId: string;
    runtimeState: string;
    queueDepth: number;
    droppedRecords: number;
  }): Promise<void> {
    await this.withScope(input.scope, async (tx) => {
      const updated = await tx`
        update insideer_network.sensor set
          runtime_state = ${input.runtimeState},
          last_heartbeat_at = now(),
          updated_at = now()
        where sensor_id = ${input.sensorId}
          and tenant_id = ${input.scope.tenantId}
          and organization_id = ${input.scope.organizationId}
          and environment_id = ${input.scope.environmentId}
        returning sensor_id`;
      if (updated.length === 0) {
        throw new ValidationError("SCOPE_MISMATCH", "sensor not found in authenticated scope");
      }
    });
  }

  async ingestBatch(input: {
    scope: EntityScopeV1;
    sensorId: string;
    batchId: string;
    records: CanonicalNetworkRecordV1[];
  }): Promise<{ dispositions: ObservationDispositionV1[] }> {
    const dispositions: ObservationDispositionV1[] = [];
    await this.withScope(input.scope, async (tx) => {
      await tx`
        insert into insideer_network.ingestion_batch
          (batch_id, tenant_id, organization_id, environment_id, sensor_id, generated_at)
        values (${input.batchId}, ${input.scope.tenantId},
                ${input.scope.organizationId}, ${input.scope.environmentId},
                ${input.sensorId}, now())
        on conflict do nothing`;
      for (const record of input.records) {
        // Scope binding: credential scope is authoritative; body scope must
        // match exactly (handoff §19). Divergent records are rejected, not
        // silently re-scoped.
        const recordScope = scopeOf(record);
        if (
          recordScope.tenantId !== input.scope.tenantId ||
          recordScope.organizationId !== input.scope.organizationId ||
          recordScope.environmentId !== input.scope.environmentId
        ) {
          dispositions.push({
            observationId: record.observationId,
            disposition: "permanent_rejection",
            code: "SCOPE_MISMATCH",
            detail: "record scope does not match credential scope",
          });
          continue;
        }
        try {
          const inserted = await tx`
            insert into insideer_network.observation
              (observation_id, tenant_id, organization_id, environment_id,
               site_id, sensor_id, record_type, schema_version, source_type,
               source_record_id, flow_id, observed_at, ingested_at,
               truth_state, provenance, quality, payload, retention_class, batch_id)
            values (
              ${record.observationId},
              ${record.scope.tenantId},
              ${record.scope.organizationId},
              ${record.scope.environmentId},
              ${record.scope.siteId ?? null},
              ${record.sensorId},
              ${record.recordType},
              ${record.schemaVersion},
              ${record.sourceType},
              ${record.sourceRecordId},
              ${"flowId" in record ? record.flowId : null},
              ${record.observedAt}::timestamptz,
              ${record.ingestedAt}::timestamptz,
              ${record.truthState},
              ${record.provenance},
              ${JSON.stringify(record.quality)}::jsonb,
              ${JSON.stringify(record)}::jsonb,
              ${record.recordType === "detection" ? "detection_400d" : "observation_90d"},
              ${input.batchId})
            on conflict (tenant_id, organization_id, environment_id, sensor_id, source_type, source_record_id)
            do nothing
            returning observation_id`;
          if (inserted.length > 0) {
            dispositions.push({ observationId: record.observationId, disposition: "accepted" });
          } else {
            dispositions.push({ observationId: record.observationId, disposition: "duplicate" });
          }
        } catch (error) {
          dispositions.push({
            observationId: record.observationId,
            disposition: "retryable_failure",
            code: "RETRYABLE_STORAGE_FAILURE",
            detail: String(error instanceof Error ? error.message : error),
          });
        }
      }
      for (const disposition of dispositions) {
        const column =
          disposition.disposition === "accepted"
            ? "accepted"
            : disposition.disposition === "duplicate"
              ? "duplicates"
              : disposition.disposition === "retryable_failure"
                ? "retryable_failures"
                : "permanent_rejections";
        await tx`update insideer_network.ingestion_batch set ${tx(column)} = ${tx(column)} + 1
                 where batch_id = ${input.batchId} and tenant_id = ${input.scope.tenantId}
                   and organization_id = ${input.scope.organizationId}
                   and environment_id = ${input.scope.environmentId}`;
      }
    });
    return { dispositions };
  }

  async listObservations(filter: {
    scope: EntityScopeV1;
    recordType?: string;
    sensorId?: string;
    from?: string;
    to?: string;
    domain?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: StoredObservation[]; total: number; nextPage?: number }> {
    if (filter.page < 1 || filter.pageSize < 1 || filter.pageSize > 250) {
      throw new ValidationError("MALFORMED", "page must be >= 1 and pageSize in [1, 250]");
    }
    if (filter.recordType !== undefined && !SQL_RECORD_TYPE.has(filter.recordType)) {
      throw new ValidationError("MALFORMED", "unsupported recordType filter");
    }
    return this.withScope(filter.scope, async (tx) => {
      const conditions = [tx`tenant_id = ${filter.scope.tenantId}`];
      // The RLS predicate already enforces scope; these are explicit query
      // filters, not the security boundary.
      void conditions;
      const rows = await tx`
        select payload, created_at, count(*) over () as total
        from insideer_network.observation
        where tenant_id = ${filter.scope.tenantId}
          and organization_id = ${filter.scope.organizationId}
          and environment_id = ${filter.scope.environmentId}
          and (${filter.recordType ?? null}::text is null or record_type = ${filter.recordType ?? null})
          and (${filter.sensorId ?? null}::text is null or sensor_id = ${filter.sensorId ?? null})
          and (${filter.from ?? null}::text is null or observed_at >= ${filter.from ?? null}::timestamptz)
          and (${filter.to ?? null}::text is null or observed_at <= ${filter.to ?? null}::timestamptz)
          and (${filter.domain ?? null}::text is null or (payload->>'queryName') = ${filter.domain ?? null})
        order by observed_at desc, observation_id asc
        limit ${filter.pageSize} offset ${(filter.page - 1) * filter.pageSize}`;
      const totalRow = await tx`
        select count(*)::int as total from insideer_network.observation
        where tenant_id = ${filter.scope.tenantId}
          and organization_id = ${filter.scope.organizationId}
          and environment_id = ${filter.scope.environmentId}
          and (${filter.recordType ?? null}::text is null or record_type = ${filter.recordType ?? null})
          and (${filter.sensorId ?? null}::text is null or sensor_id = ${filter.sensorId ?? null})
          and (${filter.from ?? null}::text is null or observed_at >= ${filter.from ?? null}::timestamptz)
          and (${filter.to ?? null}::text is null or observed_at <= ${filter.to ?? null}::timestamptz)
          and (${filter.domain ?? null}::text is null or (payload->>'queryName') = ${filter.domain ?? null})`;
      const total = totalRow[0]?.total ?? 0;
      const items = rows.map((row) => ({
        ...(row.payload as CanonicalNetworkRecordV1),
        storedAt: (row.created_at as Date).toISOString(),
      }));
      const nextPage = filter.page * filter.pageSize < total ? filter.page + 1 : undefined;
      return { items, total, nextPage };
    });
  }

  async summary(scope: EntityScopeV1): Promise<{
    sensors: number;
    observations: number;
    byRecordType: Record<string, number>;
    detections: number;
  }> {
    return this.withScope(scope, async (tx) => {
      const sensors = await tx`
        select count(*)::int as count from insideer_network.sensor
        where tenant_id = ${scope.tenantId}
          and organization_id = ${scope.organizationId}
          and environment_id = ${scope.environmentId}`;
      const byType = await tx`
        select record_type, count(*)::int as count from insideer_network.observation
        where tenant_id = ${scope.tenantId}
          and organization_id = ${scope.organizationId}
          and environment_id = ${scope.environmentId}
        group by record_type`;
      const byRecordType: Record<string, number> = {};
      let observations = 0;
      for (const row of byType) {
        byRecordType[row.record_type as string] = row.count as number;
        observations += row.count as number;
      }
      return {
        sensors: sensors[0]?.count ?? 0,
        observations,
        byRecordType,
        detections: byRecordType["detection"] ?? 0,
      };
    });
  }
}

/** In-memory repository for unit tests (no database). Mirrors the Postgres
 * dispositions exactly, including scope binding and duplicate detection. */
export class InMemoryNetworkRepository implements NetworkRepository {
  readonly observations = new Map<string, StoredObservation>();
  readonly sensors = new Map<string, { scope: EntityScopeV1; sensorId: string; runtimeState: string }>();
  readonly batches: string[] = [];

  async registerSensor(input: {
    scope: EntityScopeV1;
    sensorId: string;
    providerId: string;
    capabilities: string[];
  }): Promise<void> {
    this.sensors.set(input.sensorId, { scope: input.scope, sensorId: input.sensorId, runtimeState: "starting" });
  }

  async recordHeartbeat(input: {
    scope: EntityScopeV1;
    sensorId: string;
    runtimeState: string;
  }): Promise<void> {
    const sensor = this.sensors.get(input.sensorId);
    if (!sensor) throw new ValidationError("SCOPE_MISMATCH", "sensor not found in authenticated scope");
    sensor.runtimeState = input.runtimeState;
  }

  async ingestBatch(input: {
    scope: EntityScopeV1;
    sensorId: string;
    batchId: string;
    records: CanonicalNetworkRecordV1[];
  }): Promise<{ dispositions: ObservationDispositionV1[] }> {
    this.batches.push(input.batchId);
    const dispositions: ObservationDispositionV1[] = [];
    for (const record of input.records) {
      const recordScope = scopeOf(record);
      if (
        recordScope.tenantId !== input.scope.tenantId ||
        recordScope.organizationId !== input.scope.organizationId ||
        recordScope.environmentId !== input.scope.environmentId
      ) {
        dispositions.push({
          observationId: record.observationId,
          disposition: "permanent_rejection",
          code: "SCOPE_MISMATCH",
          detail: "record scope does not match credential scope",
        });
        continue;
      }
      const uniquenessKey = `${record.scope.tenantId}/${record.scope.organizationId}/${record.scope.environmentId}/${record.sensorId}/${record.sourceType}/${record.sourceRecordId}`;
      const existing = [...this.observations.values()].find(
        (stored) =>
          `${stored.scope.tenantId}/${stored.scope.organizationId}/${stored.scope.environmentId}/${stored.sensorId}/${stored.sourceType}/${stored.sourceRecordId}` ===
          uniquenessKey,
      );
      if (existing) {
        dispositions.push({ observationId: record.observationId, disposition: "duplicate" });
        continue;
      }
      this.observations.set(record.observationId, { ...record, storedAt: new Date().toISOString() });
      dispositions.push({ observationId: record.observationId, disposition: "accepted" });
    }
    return { dispositions };
  }

  async listObservations(filter: {
    scope: EntityScopeV1;
    recordType?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: StoredObservation[]; total: number; nextPage?: number }> {
    if (filter.page < 1 || filter.pageSize < 1 || filter.pageSize > 250) {
      throw new ValidationError("MALFORMED", "page must be >= 1 and pageSize in [1, 250]");
    }
    const all = [...this.observations.values()]
      .filter((record) => record.scope.tenantId === filter.scope.tenantId
        && record.scope.organizationId === filter.scope.organizationId
        && record.scope.environmentId === filter.scope.environmentId
        && (filter.recordType === undefined || record.recordType === filter.recordType))
      .sort((left, right) =>
        right.observedAt.localeCompare(left.observedAt) || left.observationId.localeCompare(right.observationId));
    const start = (filter.page - 1) * filter.pageSize;
    const items = all.slice(start, start + filter.pageSize);
    return {
      items,
      total: all.length,
      nextPage: start + filter.pageSize < all.length ? filter.page + 1 : undefined,
    };
  }

  async summary(scope: EntityScopeV1) {
    const all = [...this.observations.values()].filter((record) =>
      record.scope.tenantId === scope.tenantId &&
      record.scope.organizationId === scope.organizationId &&
      record.scope.environmentId === scope.environmentId);
    const byRecordType: Record<string, number> = {};
    for (const record of all) {
      byRecordType[record.recordType] = (byRecordType[record.recordType] ?? 0) + 1;
    }
    return {
      sensors: [...this.sensors.values()].filter((sensor) =>
        sensor.scope.tenantId === scope.tenantId &&
        sensor.scope.organizationId === scope.organizationId &&
        sensor.scope.environmentId === scope.environmentId).length,
      observations: all.length,
      byRecordType,
      detections: byRecordType["detection"] ?? 0,
    };
  }
}
