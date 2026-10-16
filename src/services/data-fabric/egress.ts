import "server-only";

import { createHmac, randomUUID } from "node:crypto";
import { toJsonValue } from "@/lib/json-value";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { providerRequest } from "@/services/provider-http";
import { getIntegrationConnector, updateConnectorRuntime } from "@/services/data-fabric/connectors";
import { listCanonicalIntegrationEvents } from "@/services/data-fabric/ingestion";
import { resolveSecretReference } from "@/services/data-fabric/secrets";
import { toOcsfExport } from "@/services/data-fabric/normalization";
import { recordIntegrationActivity } from "@/services/data-fabric/activity";
import type { IntegrationDelivery } from "@/types/data-fabric";
import type { EntityScope } from "@/types/tenancy";

function id() {
  return `intdel_${randomUUID().replaceAll("-", "")}`;
}

async function storeDelivery(scope: EntityScope, delivery: IntegrationDelivery) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    await tx`insert into integration_deliveries (id,tenant_id,organization_id,environment_id,connector_id,kind,state,attempts,payload,last_error,created_at,updated_at,delivered_at,record)
      values (${delivery.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${delivery.connectorId},${delivery.kind},${delivery.state},${delivery.attempts},${tx.json(toJsonValue(delivery.payload))},${delivery.lastError ?? null},${delivery.createdAt},${delivery.updatedAt},${delivery.deliveredAt ?? null},${tx.json(toJsonValue(delivery))})`;
    return delivery;
  });
}

async function updateDelivery(scope: EntityScope, delivery: IntegrationDelivery) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    await tx`update integration_deliveries set state=${delivery.state},attempts=${delivery.attempts},last_error=${delivery.lastError ?? null},updated_at=${delivery.updatedAt},delivered_at=${delivery.deliveredAt ?? null},record=${tx.json(toJsonValue(delivery))} where id=${delivery.id}`;
    return delivery;
  });
}

function adf(description: string) {
  return { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: description }] }] };
}

export async function deliverServiceManagementRecord(
  scope: EntityScope,
  actorId: string,
  connectorId: string,
  input: { title: string; description: string; sourceCaseId?: string; sourceIncidentId?: string; reason: string },
) {
  const connector = await getIntegrationConnector(scope, connectorId);
  if (
    !connector ||
    connector.state !== "enabled" ||
    !["servicenow", "jira"].includes(connector.kind) ||
    !connector.baseUrl
  )
    throw new Error("Enabled ServiceNow or Jira connector is required.");
  const secret = resolveSecretReference(connector.secretRef);
  if (!secret) throw new Error("Connector credential is not available.");
  const now = new Date().toISOString();
  let delivery: IntegrationDelivery = {
    ...scope,
    id: id(),
    connectorId,
    kind: connector.kind === "jira" ? "jira_issue" : "servicenow_record",
    state: "delivering",
    attempts: 1,
    payload: { title: input.title, sourceCaseId: input.sourceCaseId, sourceIncidentId: input.sourceIncidentId },
    createdAt: now,
    updatedAt: now,
  };
  await storeDelivery(scope, delivery);
  try {
    if (connector.kind === "servicenow") {
      const table = String(connector.settings.table ?? "incident").replace(/[^A-Za-z0-9_]/g, "");
      await providerRequest({
        provider: "ServiceNow",
        url: new URL(`/api/now/table/${table}`, connector.baseUrl).toString(),
        method: "POST",
        token: secret,
        body: {
          short_description: input.title,
          description: input.description,
          correlation_id: input.sourceCaseId ?? input.sourceIncidentId ?? delivery.id,
        },
        maximumResponseBytes: 1_000_000,
      });
    } else {
      const projectKey = String(connector.settings.projectKey ?? "").trim();
      if (!/^[A-Z][A-Z0-9_-]{0,30}$/i.test(projectKey))
        throw new Error("Jira connector requires a valid settings.projectKey.");
      const issueType = String(connector.settings.issueType ?? "Task").slice(0, 80);
      await providerRequest({
        provider: "Jira",
        url: new URL("/rest/api/3/issue", connector.baseUrl).toString(),
        method: "POST",
        token: secret,
        body: {
          fields: {
            project: { key: projectKey },
            summary: input.title,
            description: adf(input.description),
            issuetype: { name: issueType },
          },
        },
        maximumResponseBytes: 1_000_000,
      });
    }
    const doneAt = new Date().toISOString();
    delivery = { ...delivery, state: "succeeded", updatedAt: doneAt, deliveredAt: doneAt };
    await updateDelivery(scope, delivery);
    await updateConnectorRuntime(scope, connectorId, {
      deliveriesSucceeded: connector.deliveriesSucceeded + 1,
      lastSuccessAt: doneAt,
      health: "healthy",
      lastError: undefined,
    });
    await recordIntegrationActivity(scope, {
      connectorId,
      eventType: "delivery.succeeded",
      actorId,
      what: `${connector.kind} service-management record delivered.`,
      why: input.reason,
      evidence: {
        deliveryId: delivery.id,
        kind: delivery.kind,
        sourceCaseId: input.sourceCaseId,
        sourceIncidentId: input.sourceIncidentId,
      },
    });
    return delivery;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Delivery failed.";
    delivery = { ...delivery, state: "failed", lastError: message, updatedAt: new Date().toISOString() };
    await updateDelivery(scope, delivery);
    await updateConnectorRuntime(scope, connectorId, {
      deliveriesFailed: connector.deliveriesFailed + 1,
      health: "degraded",
      lastError: message,
    });
    await recordIntegrationActivity(scope, {
      connectorId,
      eventType: "delivery.failed",
      actorId,
      what: `${connector.kind} service-management delivery failed.`,
      why: input.reason,
      evidence: { deliveryId: delivery.id, error: message },
    });
    throw error;
  }
}

export async function exportSecurityEvents(
  scope: EntityScope,
  actorId: string,
  connectorId: string,
  input: { format: "canonical_json" | "ocsf_json"; since?: string; limit: number; reason: string },
) {
  const connector = await getIntegrationConnector(scope, connectorId);
  if (!connector || connector.state !== "enabled" || connector.kind !== "siem_export" || !connector.baseUrl)
    throw new Error("Enabled SIEM export connector is required.");
  const secret = resolveSecretReference(connector.secretRef);
  if (!secret) throw new Error("SIEM export signing secret is not available.");
  const events = await listCanonicalIntegrationEvents(scope, { since: input.since, limit: input.limit });
  const body = {
    schema: input.format === "ocsf_json" ? "ocsf-1.x" : "insideer-canonical-0.62",
    generatedAt: new Date().toISOString(),
    events: input.format === "ocsf_json" ? events.map(toOcsfExport) : events,
  };
  const serialized = JSON.stringify(body);
  const signature = createHmac("sha256", secret).update(serialized).digest("hex");
  const now = new Date().toISOString();
  let delivery: IntegrationDelivery = {
    ...scope,
    id: id(),
    connectorId,
    kind: "siem_event_batch",
    state: "delivering",
    attempts: 1,
    payload: { format: input.format, eventCount: events.length },
    createdAt: now,
    updatedAt: now,
  };
  await storeDelivery(scope, delivery);
  try {
    await providerRequest({
      provider: "SIEM export",
      url: connector.baseUrl,
      method: "POST",
      body,
      headers: { "x-insideer-signature": `sha256=${signature}`, "x-insideer-event-count": String(events.length) },
      maximumResponseBytes: 1_000_000,
    });
    const deliveredAt = new Date().toISOString();
    delivery = { ...delivery, state: "succeeded", updatedAt: deliveredAt, deliveredAt };
    await updateDelivery(scope, delivery);
    await updateConnectorRuntime(scope, connectorId, {
      deliveriesSucceeded: connector.deliveriesSucceeded + 1,
      lastSuccessAt: deliveredAt,
      health: "healthy",
      lastError: undefined,
    });
    await recordIntegrationActivity(scope, {
      connectorId,
      eventType: "export.succeeded",
      actorId,
      what: `Exported ${events.length} security event(s) to the SIEM connector.`,
      why: input.reason,
      evidence: { deliveryId: delivery.id, format: input.format, eventCount: events.length, since: input.since },
    });
    return { delivery, eventCount: events.length };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "SIEM export failed.";
    delivery = { ...delivery, state: "failed", lastError: message, updatedAt: new Date().toISOString() };
    await updateDelivery(scope, delivery);
    await updateConnectorRuntime(scope, connectorId, {
      deliveriesFailed: connector.deliveriesFailed + 1,
      health: "degraded",
      lastError: message,
    });
    await recordIntegrationActivity(scope, {
      connectorId,
      eventType: "export.failed",
      actorId,
      what: "SIEM event export failed.",
      why: input.reason,
      evidence: { deliveryId: delivery.id, format: input.format, error: message },
    });
    throw error;
  }
}

export async function getIntegrationDeliverySummary(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { state: string; count: number }[]
    >`select state,count(*)::int count from integration_deliveries group by state`;
    const counts = Object.fromEntries(rows.map((row) => [row.state, row.count]));
    return {
      queued: Number(counts.queued ?? 0),
      succeeded: Number(counts.succeeded ?? 0),
      failed: Number(counts.failed ?? 0),
    };
  });
}
