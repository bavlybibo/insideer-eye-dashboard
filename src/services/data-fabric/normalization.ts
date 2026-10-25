import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { OCSF_CLASSES, OCSF_MAPPING_VERSION, OCSF_SCHEMA_TARGET } from "@/services/data-fabric/catalog";
import type { CanonicalSecurityEvent, GenericInboundEvent, IntegrationConnector } from "@/types/data-fabric";
import type { EntityScope } from "@/types/tenancy";

const REDACTED_SOURCE_KEYS = /password|secret|token|authorization|cookie|session|credential|api.?key/i;

export function payloadSha256(payload: unknown) {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function selectedFields(input?: GenericInboundEvent["selectedFields"]) {
  if (!input) return undefined;
  const entries = Object.entries(input)
    .filter(([key]) => !REDACTED_SOURCE_KEYS.test(key))
    .slice(0, 32);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function activityFor(input: GenericInboundEvent) {
  if (input.kind === "authentication") {
    if (input.status === "success") return { activityId: 1, activityName: "Logon" };
    return { activityId: 1, activityName: "Logon" };
  }
  if (["detection_finding", "incident_finding", "vulnerability_finding"].includes(input.kind)) return { activityId: 1, activityName: "Create" };
  return { activityId: 99, activityName: "Other" };
}

export function normalizeGenericEvent(scope: EntityScope, connector: IntegrationConnector, input: GenericInboundEvent, rawPayload: unknown = input): CanonicalSecurityEvent {
  const eventClass = OCSF_CLASSES[input.kind];
  const activity = activityFor(input);
  const ingestedAt = new Date().toISOString();
  return {
    ...scope,
    id: `fabric_evt_${randomUUID().replaceAll("-", "")}`,
    connectorId: connector.id,
    sourceEventId: input.sourceEventId,
    sourceKind: connector.kind,
    kind: input.kind,
    observedAt: input.observedAt,
    ingestedAt,
    severity: input.severity ?? "unknown",
    status: input.status,
    actor: input.actor,
    device: input.device,
    source: input.source,
    destination: input.destination,
    finding: input.finding ? { ...input.finding, cveId: input.finding.cveId?.toUpperCase() } : undefined,
    message: input.message,
    labels: [...new Set(input.labels ?? [])].slice(0, 32),
    ocsf: {
      ...eventClass,
      ...activity,
      typeUid: eventClass.classUid ? eventClass.classUid * 100 + activity.activityId : 0,
      version: OCSF_SCHEMA_TARGET,
    },
    provenance: {
      sourceProduct: connector.name,
      sourceApi: connector.baseUrl,
      sourcePayloadSha256: payloadSha256(rawPayload),
      mappingProfile: connector.mappingProfile,
      mappingVersion: OCSF_MAPPING_VERSION,
      rawRetention: connector.rawRetention,
    },
    selectedFields: connector.rawRetention === "selected_fields" ? selectedFields(input.selectedFields) : undefined,
  };
}

export function toOcsfExport(event: CanonicalSecurityEvent) {
  const severityId = { unknown: 0, informational: 1, low: 2, medium: 3, high: 4, critical: 5 }[event.severity];
  return {
    category_uid: event.ocsf.categoryUid,
    category_name: event.ocsf.categoryName,
    class_uid: event.ocsf.classUid,
    class_name: event.ocsf.className,
    activity_id: event.ocsf.activityId ?? 99,
    activity_name: event.ocsf.activityName ?? "Other",
    type_uid: event.ocsf.typeUid ?? 0,
    time: new Date(event.observedAt).getTime(),
    severity_id: severityId,
    severity: event.severity,
    status: event.status,
    message: event.message,
    metadata: {
      version: event.ocsf.version,
      event_code: event.sourceEventId,
      product: { name: event.provenance.sourceProduct, vendor_name: event.sourceKind },
      log_source: event.connectorId,
      original_event_uid: event.sourceEventId,
      processed_time: new Date(event.ingestedAt).getTime(),
    },
    actor: event.actor ? { user: { uid: event.actor.userId, name: event.actor.username, email_addr: event.actor.email }, session: undefined } : undefined,
    src_endpoint: event.source || event.actor?.ip ? { ip: event.source?.ip ?? event.actor?.ip, port: event.source?.port, hostname: event.source?.hostname } : undefined,
    dst_endpoint: event.destination ? { ip: event.destination.ip, port: event.destination.port, hostname: event.destination.hostname, domain: event.destination.domain } : undefined,
    device: event.device ? { uid: event.device.id, hostname: event.device.hostname, ip: event.device.ip } : undefined,
    finding_info: event.finding ? { uid: event.sourceEventId, title: event.finding.title, types: event.finding.techniqueIds } : undefined,
    vulnerabilities: event.finding?.cveId ? [{ cve: { uid: event.finding.cveId } }] : undefined,
    unmapped: event.selectedFields ? { insideer_selected_fields: event.selectedFields } : undefined,
  };
}
