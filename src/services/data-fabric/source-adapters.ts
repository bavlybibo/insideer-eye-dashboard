import "server-only";

import { randomUUID } from "node:crypto";
import { sameOriginContinuationUrl } from "@/domain/truth/data-fabric-continuation";
import { providerRequest } from "@/services/provider-http";
import { resolveSecretReference } from "@/services/data-fabric/secrets";
import type { GenericInboundEvent, IntegrationConnector } from "@/types/data-fabric";

export type PullResult = { events: GenericInboundEvent[]; cursor?: string; complete: boolean };

type JsonRecord = Record<string, unknown>;
const object = (value: unknown): JsonRecord =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const array = (value: unknown) => (Array.isArray(value) ? value : []);

function iso(value: unknown) {
  const parsed = text(value);
  if (!parsed) return new Date().toISOString();
  const date = new Date(parsed);
  return Number.isNaN(date.valueOf()) ? new Date().toISOString() : date.toISOString();
}

function severity(value: unknown): GenericInboundEvent["severity"] {
  const normalized = String(value ?? "").toLowerCase();
  if (["critical", "high", "medium", "low", "informational"].includes(normalized))
    return normalized as GenericInboundEvent["severity"];
  return "unknown";
}

function absolute(base: string, path: string) {
  return new URL(path, base.endsWith("/") ? base : `${base}/`).toString();
}

async function pullEntra(connector: IntegrationConnector, correlationId: string): Promise<PullResult> {
  const token = resolveSecretReference(connector.secretRef);
  if (!token || !connector.baseUrl)
    throw new Error("Entra connector requires a resolved bearer credential and base URL.");
  const profile = connector.mappingProfile;
  const path = profile === "entra.audit" ? "auditLogs/directoryAudits?$top=100" : "auditLogs/signIns?$top=100";
  const requestUrl = sameOriginContinuationUrl(connector.baseUrl, connector.cursor, path);
  const payload = object(
    await providerRequest<unknown>({
      provider: "Microsoft Entra",
      url: requestUrl,
      token,
      correlationId,
      maximumResponseBytes: 2_500_000,
    }),
  );
  const events: GenericInboundEvent[] = array(payload.value).map((entry): GenericInboundEvent => {
    const item = object(entry);
    if (profile === "entra.audit") {
      const initiatedBy = object(item.initiatedBy);
      const user = object(initiatedBy.user);
      return {
        sourceEventId: text(item.id) ?? randomUUID(),
        observedAt: iso(item.activityDateTime),
        kind: "account_change",
        status: String(item.result ?? "").toLowerCase() === "success" ? "success" : "unknown",
        actor: { userId: text(user.id), username: text(user.userPrincipalName), ip: text(user.ipAddress) },
        message: text(item.activityDisplayName),
        selectedFields: { category: text(item.category) ?? null, operationType: text(item.operationType) ?? null },
      };
    }
    const userDisplayName = text(item.userDisplayName);
    return {
      sourceEventId: text(item.id) ?? randomUUID(),
      observedAt: iso(item.createdDateTime),
      kind: "authentication",
      status: Number(item.status ? object(item.status).errorCode : 1) === 0 ? "success" : "failure",
      actor: { userId: text(item.userId), username: text(item.userPrincipalName), ip: text(item.ipAddress) },
      device: { id: text(object(item.deviceDetail).deviceId), hostname: text(object(item.deviceDetail).displayName) },
      message: userDisplayName ? `Sign-in observed for ${userDisplayName}.` : "Microsoft Entra sign-in observed.",
      selectedFields: {
        appDisplayName: text(item.appDisplayName) ?? null,
        clientAppUsed: text(item.clientAppUsed) ?? null,
        conditionalAccessStatus: text(item.conditionalAccessStatus) ?? null,
      },
    };
  });
  const cursor = text(payload["@odata.nextLink"]);
  return { events, cursor, complete: !cursor };
}

async function pullMicrosoft365(connector: IntegrationConnector, correlationId: string): Promise<PullResult> {
  const token = resolveSecretReference(connector.secretRef);
  if (!token || !connector.baseUrl)
    throw new Error("Microsoft 365 connector requires a resolved bearer credential and base URL.");
  const alerts = connector.mappingProfile === "m365.security.alerts";
  const path = alerts ? "security/alerts_v2?$top=100" : "security/incidents?$top=100";
  const requestUrl = sameOriginContinuationUrl(connector.baseUrl, connector.cursor, path);
  const payload = object(
    await providerRequest<unknown>({
      provider: "Microsoft Graph Security",
      url: requestUrl,
      token,
      correlationId,
      maximumResponseBytes: 3_000_000,
    }),
  );
  const events = array(payload.value).map((entry): GenericInboundEvent => {
    const item = object(entry);
    return {
      sourceEventId: text(item.id) ?? randomUUID(),
      observedAt: iso(item.lastUpdateDateTime ?? item.createdDateTime),
      kind: alerts ? "detection_finding" : "incident_finding",
      severity: severity(item.severity),
      status: text(item.status) === "resolved" ? "success" : "unknown",
      finding: { title: text(item.title ?? item.displayName) },
      message: text(item.title ?? item.displayName),
      selectedFields: {
        status: text(item.status) ?? null,
        classification: text(item.classification) ?? null,
        determination: text(item.determination) ?? null,
        serviceSource: text(item.serviceSource) ?? null,
      },
    };
  });
  const cursor = text(payload["@odata.nextLink"]);
  return { events, cursor, complete: !cursor };
}

async function pullOkta(connector: IntegrationConnector, correlationId: string): Promise<PullResult> {
  const token = resolveSecretReference(connector.secretRef);
  if (!token || !connector.baseUrl) throw new Error("Okta connector requires a resolved API token and base URL.");
  const since = connector.lastSuccessAt ?? new Date(Date.now() - 15 * 60_000).toISOString();
  const url = new URL("/api/v1/logs", connector.baseUrl);
  url.searchParams.set("limit", "100");
  url.searchParams.set("since", since);
  const payload = await providerRequest<unknown[]>({
    provider: "Okta System Log",
    url: url.toString(),
    headers: { authorization: `SSWS ${token}` },
    correlationId,
    maximumResponseBytes: 2_500_000,
  });
  const events = array(payload).map((entry): GenericInboundEvent => {
    const item = object(entry);
    const actor = object(item.actor);
    const client = object(item.client);
    const outcome = object(item.outcome);
    const eventType = text(item.eventType) ?? "";
    const kind =
      eventType.includes("authentication") || eventType.includes("session") ? "authentication" : "account_change";
    return {
      sourceEventId: text(item.uuid) ?? randomUUID(),
      observedAt: iso(item.published),
      kind,
      status:
        text(outcome.result) === "SUCCESS" ? "success" : text(outcome.result) === "FAILURE" ? "failure" : "unknown",
      actor: { userId: text(actor.id), username: text(actor.alternateId), ip: text(client.ipAddress) },
      message: text(item.displayMessage),
      selectedFields: { eventType, outcomeReason: text(outcome.reason) ?? null },
    };
  });
  return { events, complete: true };
}

async function pullGoogleWorkspace(connector: IntegrationConnector, correlationId: string): Promise<PullResult> {
  const token = resolveSecretReference(connector.secretRef);
  if (!token || !connector.baseUrl)
    throw new Error("Google Workspace connector requires a resolved bearer credential and base URL.");
  const applicationName = String(connector.settings.applicationName ?? "admin");
  const startTime = connector.lastSuccessAt ?? new Date(Date.now() - 15 * 60_000).toISOString();
  const params = new URLSearchParams({ maxResults: "100", startTime });
  if (connector.cursor) params.set("pageToken", connector.cursor);
  const path = `activity/users/all/applications/${encodeURIComponent(applicationName)}?${params.toString()}`;
  const payload = object(
    await providerRequest<unknown>({
      provider: "Google Workspace Admin Reports",
      url: absolute(connector.baseUrl, path),
      token,
      correlationId,
      maximumResponseBytes: 2_500_000,
    }),
  );
  const events: GenericInboundEvent[] = [];
  for (const entry of array(payload.items)) {
    const item = object(entry);
    const id = object(item.id);
    const actor = object(item.actor);
    for (const eventRaw of array(item.events)) {
      const event = object(eventRaw);
      const name = text(event.name) ?? "activity";
      events.push({
        sourceEventId: `${text(id.uniqueQualifier) ?? randomUUID()}:${name}`,
        observedAt: iso(id.time),
        kind: applicationName === "login" ? "authentication" : "api_activity",
        actor: { userId: text(actor.profileId), email: text(actor.email) },
        message: name,
        selectedFields: { applicationName, eventType: text(event.type) ?? null },
      });
    }
  }
  const cursor = text(payload.nextPageToken);
  return { events, cursor, complete: !cursor };
}

export async function pullConnectorEvents(
  connector: IntegrationConnector,
  correlationId: string = randomUUID(),
): Promise<PullResult> {
  if (connector.transport !== "poll") throw new Error("Connector is not a polling integration.");
  if (connector.kind === "entra") return pullEntra(connector, correlationId);
  if (connector.kind === "microsoft_365") return pullMicrosoft365(connector, correlationId);
  if (connector.kind === "okta") return pullOkta(connector, correlationId);
  if (connector.kind === "google_workspace") return pullGoogleWorkspace(connector, correlationId);
  throw new Error(`No polling adapter is available for ${connector.kind}.`);
}
