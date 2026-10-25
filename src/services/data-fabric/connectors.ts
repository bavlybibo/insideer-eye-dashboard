import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { dbClock } from "@/repositories/postgres-insider-risk/db-clock";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { templateForKind } from "@/services/data-fabric/catalog";
import { recordIntegrationActivityTx } from "@/services/data-fabric/activity";
import { secretReferencePosture, sha256 } from "@/services/data-fabric/secrets";
import type { IntegrationConnector, IntegrationCreateInput, IntegrationUpdateInput } from "@/types/data-fabric";
import type { EntityScope } from "@/types/tenancy";

const defaultBaseUrls: Partial<Record<IntegrationConnector["kind"], string>> = {
  entra: "https://graph.microsoft.com/v1.0",
  microsoft_365: "https://graph.microsoft.com/v1.0",
  google_workspace: "https://admin.googleapis.com/admin/reports/v1",
};

const MAX_CONNECTOR_SCHEDULE_MS = 7 * 24 * 60 * 60_000;

function connectorId() { return `int_${randomUUID().replaceAll("-", "")}`; }
function scheduleDelayMs(minutes: number | undefined) {
  return Math.max(1, minutes ?? 15) * 60_000;
}

async function syncScheduleIndex(tx: Sql, connector: IntegrationConnector) {
  if (connector.transport !== "poll") {
    await tx`delete from integration_schedule_index where connector_id=${connector.id}`;
    return;
  }
  await tx`
    insert into integration_schedule_index (connector_id,tenant_id,organization_id,environment_id,state,transport,connector_version,next_sync_at,lease_id,lease_until,updated_at)
    values (${connector.id},${connector.tenantId},${connector.organizationId},${connector.environmentId},${connector.state},${connector.transport},${connector.version},${connector.nextSyncAt ?? null},null,null,${connector.updatedAt})
    on conflict (connector_id) do update set state=excluded.state,transport=excluded.transport,connector_version=excluded.connector_version,next_sync_at=excluded.next_sync_at,updated_at=excluded.updated_at`;
}

function validateInput(input: IntegrationCreateInput) {
  const template = templateForKind(input.kind);
  if (!template) throw new Error("Unsupported integration kind.");
  const transport = input.transport ?? template.defaultTransport;
  if (!template.transports.includes(transport)) throw new Error(`${template.label} does not support the selected transport.`);
  if (["okta","servicenow","jira","siem_export"].includes(input.kind) && !input.baseUrl) throw new Error(`${template.label} requires an explicit base URL.`);
  if (transport === "poll" && !input.secretRef) throw new Error(`${template.label} polling requires a server-side secret reference.`);
  if (["webhook","http_push"].includes(transport) && !input.webhookToken) throw new Error(`${template.label} inbound transport requires a one-time webhook token whose digest will be stored.`);
  if (transport === "export" && !input.secretRef) throw new Error(`${template.label} egress requires a server-side secret reference.`);
  return { template, transport };
}

export async function listIntegrationConnectors(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors order by updated_at desc limit 250`;
    return rows.map((row) => row.record);
  });
}

export async function getIntegrationConnector(scope: EntityScope, id: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${id} limit 1`;
    return rows[0]?.record;
  });
}

export async function createIntegrationConnector(scope: EntityScope, actorId: string, input: IntegrationCreateInput) {
  const { template, transport } = validateInput(input);
  const scheduleMinutes = transport === "poll" ? (input.scheduleMinutes ?? 15) : undefined;
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const clock = dbClock(tx);
    const timing = scheduleMinutes
      ? await clock.nowAndAfterMilliseconds(scheduleDelayMs(scheduleMinutes), { maximumMs: MAX_CONNECTOR_SCHEDULE_MS })
      : { now: await clock.nowIso(), scheduledAt: undefined };
    const connector: IntegrationConnector = {
      ...scope,
      id: connectorId(),
      name: input.name,
      kind: input.kind,
      direction: template.direction,
      transport,
      state: "draft",
      health: "not_configured",
      baseUrl: input.baseUrl ?? defaultBaseUrls[input.kind],
      secretRef: input.secretRef,
      tokenSha256: input.webhookToken ? sha256(input.webhookToken) : undefined,
      scheduleMinutes,
      mappingProfile: input.mappingProfile ?? template.mappingProfiles[0],
      rawRetention: input.rawRetention ?? "hash_only",
      settings: input.settings ?? {},
      eventsIngested: 0,
      deliveriesSucceeded: 0,
      deliveriesFailed: 0,
      nextSyncAt: timing.scheduledAt,
      version: 1,
      createdAt: timing.now,
      updatedAt: timing.now,
    };
    await tx`insert into integration_connectors (id,tenant_id,organization_id,environment_id,name,kind,direction,transport,state,health,mapping_profile,base_url,secret_ref,token_sha256,schedule_minutes,next_sync_at,version,created_at,updated_at,record)
      values (${connector.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${connector.name},${connector.kind},${connector.direction},${connector.transport},${connector.state},${connector.health},${connector.mappingProfile},${connector.baseUrl ?? null},${connector.secretRef ?? null},${connector.tokenSha256 ?? null},${connector.scheduleMinutes ?? null},${connector.nextSyncAt ?? null},1,${timing.now},${timing.now},${tx.json(connector)})`;
    await syncScheduleIndex(tx, connector);
    await recordIntegrationActivityTx(tx, scope, { connectorId: connector.id, eventType: "connector.created", actorId, what: `${template.label} connector ${connector.name} created.`, why: "Connector configuration created through the governed integrations workspace.", evidence: { kind: connector.kind, transport: connector.transport, mappingProfile: connector.mappingProfile, rawRetention: connector.rawRetention, secretPosture: secretReferencePosture(connector.secretRef) } });
    return connector;
  });
}

export async function updateIntegrationConnector(scope: EntityScope, actorId: string, id: string, input: IntegrationUpdateInput, reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${id} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Integration connector was not found.");
    if (current.version !== input.expectedVersion) throw new Error("VERSION_CONFLICT: refresh the connector before editing it.");
    const scheduleMinutes = input.scheduleMinutes ?? current.scheduleMinutes;
    const clock = dbClock(tx);
    const timing = current.transport === "poll" && input.scheduleMinutes
      ? await clock.nowAndAfterMilliseconds(scheduleDelayMs(input.scheduleMinutes), { maximumMs: MAX_CONNECTOR_SCHEDULE_MS })
      : { now: await clock.nowIso(), scheduledAt: current.nextSyncAt };
    const next: IntegrationConnector = {
      ...current,
      name: input.name ?? current.name,
      baseUrl: input.baseUrl ?? current.baseUrl,
      secretRef: input.secretRef ?? current.secretRef,
      scheduleMinutes,
      mappingProfile: input.mappingProfile ?? current.mappingProfile,
      rawRetention: input.rawRetention ?? current.rawRetention,
      settings: input.settings ? { ...current.settings, ...input.settings } : current.settings,
      version: current.version + 1,
      updatedAt: timing.now,
      nextSyncAt: timing.scheduledAt,
    };
    await tx`update integration_connectors set name=${next.name},base_url=${next.baseUrl ?? null},secret_ref=${next.secretRef ?? null},schedule_minutes=${next.scheduleMinutes ?? null},mapping_profile=${next.mappingProfile},version=${next.version},next_sync_at=${next.nextSyncAt ?? null},updated_at=${timing.now},record=${tx.json(next)} where id=${id}`;
    await syncScheduleIndex(tx, next);
    await recordIntegrationActivityTx(tx, scope, { connectorId: id, eventType: "connector.updated", actorId, what: `Connector ${next.name} configuration updated.`, why: reason, evidence: { version: next.version, mappingProfile: next.mappingProfile, rawRetention: next.rawRetention } });
    return next;
  });
}

export async function setIntegrationState(scope: EntityScope, actorId: string, id: string, expectedVersion: number, enabled: boolean, reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${id} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Integration connector was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the connector before changing state.");
    if (enabled) {
      if (current.transport === "poll" || current.transport === "export") resolveConnectorReadiness(current);
      if (["webhook","http_push"].includes(current.transport) && !current.tokenSha256) throw new Error("Inbound connector requires a webhook token before it can be enabled.");
    }
    const now = await dbClock(tx).nowIso();
    const next: IntegrationConnector = { ...current, state: enabled ? "enabled" : "disabled", health: enabled ? "no_data" : current.health, version: current.version + 1, updatedAt: now, nextSyncAt: enabled && current.transport === "poll" ? now : current.nextSyncAt };
    await tx`update integration_connectors set state=${next.state},health=${next.health},version=${next.version},updated_at=${now},next_sync_at=${next.nextSyncAt ?? null},record=${tx.json(next)} where id=${id}`;
    await syncScheduleIndex(tx, next);
    await recordIntegrationActivityTx(tx, scope, { connectorId: id, eventType: enabled ? "connector.enabled" : "connector.disabled", actorId, what: `Connector ${current.name} ${enabled ? "enabled" : "disabled"}.`, why: reason, evidence: { transport: current.transport, version: next.version } });
    return next;
  });
}

export async function rotateWebhookToken(scope: EntityScope, actorId: string, id: string, expectedVersion: number, token: string, reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${id} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Integration connector was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the connector before rotating credentials.");
    if (!["webhook","http_push"].includes(current.transport)) throw new Error("Only inbound push connectors use a webhook token digest.");
    const now = await dbClock(tx).nowIso();
    const next = { ...current, tokenSha256: sha256(token), version: current.version + 1, updatedAt: now } satisfies IntegrationConnector;
    await tx`update integration_connectors set token_sha256=${next.tokenSha256},version=${next.version},updated_at=${now},record=${tx.json(next)} where id=${id}`;
    await recordIntegrationActivityTx(tx, scope, { connectorId: id, eventType: "connector.credential.rotated", actorId, what: `Webhook credential digest rotated for ${current.name}.`, why: reason, evidence: { plaintextStored: false } });
    return next;
  });
}

export function resolveConnectorReadiness(connector: IntegrationConnector) {
  const template = templateForKind(connector.kind);
  if (!template) throw new Error("Unsupported integration template.");
  if ((connector.transport === "poll" || connector.transport === "export") && !connector.secretRef) throw new Error("Connector requires a server-side secret reference before enablement.");
  if (["okta","servicenow","jira","siem_export"].includes(connector.kind) && !connector.baseUrl) throw new Error("Connector requires a base URL before enablement.");
  const secret = secretReferencePosture(connector.secretRef);
  if ((connector.transport === "poll" || connector.transport === "export") && !secret.resolvable) {
    throw new Error("Connector secret reference is configured but not resolvable by this deployment. External secret references require a deployment resolver before enablement.");
  }
  return { template, secret };
}

type ConnectorRuntimePatch = Partial<Pick<IntegrationConnector,"health"|"lastAttemptAt"|"lastSuccessAt"|"lastEventAt"|"lastError"|"cursor"|"eventsIngested"|"deliveriesSucceeded"|"deliveriesFailed">>;
type ConnectorRuntimeTiming = { markAttemptNow?: boolean; markSuccessNow?: boolean; nextSyncAfterMs?: number };

/** Runtime scheduling deliberately accepts delays, never application-generated schedule timestamps. */
export async function updateConnectorRuntime(scope: EntityScope, id: string, patch: ConnectorRuntimePatch, timing: ConnectorRuntimeTiming = {}) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${id} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Integration connector was not found.");
    const clock = dbClock(tx);
    const authoritative = timing.nextSyncAfterMs !== undefined
      ? await clock.nowAndAfterMilliseconds(timing.nextSyncAfterMs, { maximumMs: MAX_CONNECTOR_SCHEDULE_MS })
      : { now: await clock.nowIso(), scheduledAt: current.nextSyncAt };
    const next: IntegrationConnector = {
      ...current,
      ...patch,
      lastAttemptAt: timing.markAttemptNow ? authoritative.now : patch.lastAttemptAt ?? current.lastAttemptAt,
      lastSuccessAt: timing.markSuccessNow ? authoritative.now : patch.lastSuccessAt ?? current.lastSuccessAt,
      nextSyncAt: authoritative.scheduledAt,
      updatedAt: authoritative.now,
    };
    await tx`update integration_connectors set state=${next.state},health=${next.health},next_sync_at=${next.nextSyncAt ?? null},last_attempt_at=${next.lastAttemptAt ?? null},last_success_at=${next.lastSuccessAt ?? null},last_event_at=${next.lastEventAt ?? null},updated_at=${authoritative.now},record=${tx.json(next)} where id=${id}`;
    await syncScheduleIndex(tx, next);
    return next;
  });
}
