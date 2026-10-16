import "server-only";

import type { Sql } from "postgres";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { normalizeGenericEvent } from "@/services/data-fabric/normalization";
import type { CanonicalEventKind, CanonicalSecurityEvent, GenericInboundEvent, IntegrationConnector } from "@/types/data-fabric";
import type { EntityScope } from "@/types/tenancy";

async function loadConnectorTx(tx: Sql, connectorId: string) {
  const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${connectorId} limit 1`;
  return rows[0]?.record;
}

export async function ingestIntegrationEvents(scope: EntityScope, connectorId: string, inputs: GenericInboundEvent[], rawPayload: unknown = inputs) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const connector = await loadConnectorTx(tx, connectorId);
    if (!connector) throw new Error("Integration connector was not found.");
    if (connector.state !== "enabled") throw new Error("Integration connector is not enabled.");
    if (inputs.length > 500) throw new Error("Integration batch exceeds 500 events.");

    let inserted = 0;
    let lastEventAt = connector.lastEventAt;
    for (const input of inputs) {
      const event = normalizeGenericEvent(scope, connector, input, rawPayload);
      const rows = await tx<{ id: string }[]>`
        insert into integration_events (
          id,tenant_id,organization_id,environment_id,connector_id,source_event_id,event_kind,
          ocsf_class_uid,observed_at,ingested_at,severity,source_payload_sha256,record
        ) values (
          ${event.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${connector.id},${event.sourceEventId},${event.kind},
          ${event.ocsf.classUid},${event.observedAt},${event.ingestedAt},${event.severity},${event.provenance.sourcePayloadSha256},${tx.json(event)}
        ) on conflict (tenant_id,organization_id,environment_id,connector_id,source_event_id) do nothing
        returning id`;
      if (rows.length) {
        inserted += 1;
        if (!lastEventAt || event.observedAt > lastEventAt) lastEventAt = event.observedAt;
      }
    }

    const now = new Date().toISOString();
    const next: IntegrationConnector = {
      ...connector,
      health: inserted || connector.eventsIngested ? "healthy" : "no_data",
      eventsIngested: connector.eventsIngested + inserted,
      lastEventAt,
      lastSuccessAt: now,
      lastAttemptAt: now,
      lastError: undefined,
      updatedAt: now,
    };
    await tx`update integration_connectors set health=${next.health},last_attempt_at=${now},last_success_at=${now},last_event_at=${lastEventAt ?? null},updated_at=${now},record=${tx.json(next)} where id=${connector.id}`;
    return { accepted: inputs.length, inserted, duplicates: inputs.length - inserted, connector: next };
  });
}

export async function listCanonicalIntegrationEvents(scope: EntityScope, input: { connectorId?: string; kind?: CanonicalEventKind; since?: string; limit?: number } = {}) {
  const sql = getPostgresClient();
  const limit = Math.min(1000, Math.max(1, input.limit ?? 250));
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: CanonicalSecurityEvent }[]>`
      select record from integration_events
      where (${input.connectorId ?? null}::text is null or connector_id=${input.connectorId ?? null})
        and (${input.kind ?? null}::text is null or event_kind=${input.kind ?? null})
        and (${input.since ?? null}::timestamptz is null or observed_at >= ${input.since ?? null}::timestamptz)
      order by observed_at desc
      limit ${limit}`;
    return rows.map((row) => row.record);
  });
}

export async function getIntegrationEventSummary(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const totals = await tx<{ total: number; last_24h: number; last_event_at: string | null }[]>`
      select count(*)::int total,
        count(*) filter (where observed_at >= now() - interval '24 hours')::int last_24h,
        max(observed_at)::text last_event_at
      from integration_events`;
    const kinds = await tx<{ kind: CanonicalEventKind; count: number }[]>`
      select event_kind kind,count(*)::int count from integration_events
      where observed_at >= now() - interval '24 hours'
      group by event_kind order by count(*) desc,event_kind asc limit 16`;
    return { total: totals[0]?.total ?? 0, last24h: totals[0]?.last_24h ?? 0, lastEventAt: totals[0]?.last_event_at ?? undefined, byKind: kinds };
  });
}
