import "server-only";

import { randomUUID } from "node:crypto";
import { connectorCheckpoint } from "@/domain/truth/data-fabric-continuation";
import { getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import { getIntegrationConnector, updateConnectorRuntime } from "@/services/data-fabric/connectors";
import { ingestIntegrationEvents } from "@/services/data-fabric/ingestion";
import { pullConnectorEvents } from "@/services/data-fabric/source-adapters";
import { recordIntegrationActivity } from "@/services/data-fabric/activity";
import type { EntityScope } from "@/types/tenancy";

const LEASE_SECONDS = 5 * 60;

export async function syncIntegrationConnector(
  scope: EntityScope,
  connectorId: string,
  correlationId: string = randomUUID(),
  actorId = "system:platform-scheduler",
  reason = "Scheduled connector synchronization.",
) {
  const connector = await getIntegrationConnector(scope, connectorId);
  if (!connector) throw new Error("Integration connector was not found.");
  if (connector.state !== "enabled") throw new Error("Integration connector is not enabled.");
  if (connector.transport !== "poll") throw new Error("Only poll connectors can be synchronized.");
  await updateConnectorRuntime(scope, connectorId, {}, { markAttemptNow: true });
  try {
    const pulled = await pullConnectorEvents(connector, correlationId);
    const result = await ingestIntegrationEvents(scope, connectorId, pulled.events, {
      provider: connector.kind,
      count: pulled.events.length,
      correlationId,
    });
    const checkpoint = connectorCheckpoint({
      cursor: pulled.cursor,
      eventCount: pulled.events.length,
      scheduleMinutes: connector.scheduleMinutes ?? 15,
    });
    const updated = await updateConnectorRuntime(
      scope,
      connectorId,
      {
        cursor: checkpoint.cursor,
        health: checkpoint.health,
        lastError: undefined,
      },
      {
        markSuccessNow: checkpoint.markSuccess,
        nextSyncAfterMs: checkpoint.nextSyncDelayMs,
      },
    );
    await recordIntegrationActivity(scope, {
      connectorId,
      eventType: checkpoint.complete ? "sync.succeeded" : "sync.page_succeeded",
      actorId,
      what: checkpoint.complete
        ? `Connector synchronization completed with ${result.inserted} new event(s) on the final page.`
        : `Connector page persisted with ${result.inserted} new event(s); continuation remains pending.`,
      why: reason,
      evidence: {
        correlationId,
        accepted: result.accepted,
        inserted: result.inserted,
        duplicates: result.duplicates,
        complete: checkpoint.complete,
        continuationPending: !checkpoint.complete,
      },
    });
    return { ...result, connector: updated, correlationId };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Connector synchronization failed.";
    await updateConnectorRuntime(
      scope,
      connectorId,
      { health: "error", lastError: message },
      {
        nextSyncAfterMs: (connector.scheduleMinutes ?? 15) * 60_000,
      },
    );
    await recordIntegrationActivity(scope, {
      connectorId,
      eventType: "sync.failed",
      actorId,
      what: "Connector synchronization failed.",
      why: reason,
      evidence: { correlationId, error: message },
    });
    throw error;
  }
}

type Lease = EntityScope & { connectorId: string; leaseId: string };

async function claimDueConnectors(limit: number): Promise<Lease[]> {
  const sql = getPostgresSchedulerClient();
  const leaseId = `fabric_lease_${randomUUID().replaceAll("-", "")}`;
  return sql.begin(async (tx) => {
    const rows = await tx<
      { connector_id: string; tenant_id: string; organization_id: string; environment_id: string }[]
    >`
      select connector_id,tenant_id,organization_id,environment_id
      from integration_schedule_index
      where state='enabled' and transport='poll' and next_sync_at <= now()
        and (lease_until is null or lease_until < now())
      order by next_sync_at asc,connector_id asc
      for update skip locked limit ${limit}`;
    if (!rows.length) return [];
    const ids = rows.map((row) => row.connector_id);
    await tx`update integration_schedule_index set lease_id=${leaseId},lease_until=now() + (${LEASE_SECONDS} * interval '1 second'),updated_at=now() where connector_id in ${tx(ids)}`;
    return rows.map((row) => ({
      connectorId: row.connector_id,
      tenantId: row.tenant_id,
      organizationId: row.organization_id,
      environmentId: row.environment_id,
      leaseId,
    }));
  }) as Promise<Lease[]>;
}

async function releaseLease(lease: Lease) {
  const sql = getPostgresSchedulerClient();
  await sql`update integration_schedule_index set lease_id=null,lease_until=null,updated_at=now() where connector_id=${lease.connectorId} and lease_id=${lease.leaseId}`;
}

export async function runDueIntegrationConnectors(limit = 20) {
  const leases = await claimDueConnectors(Math.min(50, Math.max(1, limit)));
  const results: Array<{ connectorId: string; ok: boolean; error?: string }> = [];
  for (const lease of leases) {
    const scope = {
      tenantId: lease.tenantId,
      organizationId: lease.organizationId,
      environmentId: lease.environmentId,
    };
    try {
      await syncIntegrationConnector(scope, lease.connectorId);
      results.push({ connectorId: lease.connectorId, ok: true });
    } catch (error) {
      results.push({
        connectorId: lease.connectorId,
        ok: false,
        error: error instanceof Error ? error.message : "Sync failed.",
      });
    } finally {
      await releaseLease(lease);
    }
  }
  return { claimed: leases.length, results };
}
