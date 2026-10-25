import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import {
  loadOperationalAlertStates,
  upsertOperationalAlertState,
} from "@/repositories/operations/operational-alert.repository";
import { exactProcessResponseCompatibility } from "@/lib/agents/capabilities";
import {
  buildOperationalAlertEvidenceSummary,
  evidenceAvailabilityForAlert,
} from "@/features/alerts/detection-evidence-view-model";
import { listAlertDetectionEvidenceReadModels } from "@/services/detection-evidence.service";
import {
  eventDetail,
  eventTitle,
  isAgentSelfNoise,
  isExplicitDetectionEvent,
} from "@/services/endpoint-intelligence.shared";
import type { EndpointSnapshot } from "@/services/endpoint-snapshot.service";
import type {
  InsiderIncident,
  NormalizedTelemetryEvent,
  SecurityAuditEvent,
  TelemetrySeverity,
} from "@/types/insider-risk";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { OperationalAlert, OperationalAlertCenterData, OperationalAlertStatus } from "@/types/operational-alert";
import type { EntityScope } from "@/types/tenancy";

const severityRank: Record<TelemetrySeverity, number> = {
  informational: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const ALERT_WINDOW_MS = 30 * 60 * 1000;
const ALERT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function alertWorthy(event: NormalizedTelemetryEvent) {
  if (isAgentSelfNoise(event)) return false;
  return isExplicitDetectionEvent(event);
}

function alertWindow(event: NormalizedTelemetryEvent) {
  return Math.floor(new Date(event.occurredAt).getTime() / ALERT_WINDOW_MS);
}

function stableFingerprint(event: NormalizedTelemetryEvent) {
  const supplied = event.metadata.alertFingerprint;
  if (typeof supplied === "string" && supplied.trim()) return supplied.trim();
  const raw = [
    event.eventType,
    event.severity,
    event.userId ?? "",
    event.deviceId ?? "",
    event.process?.name ?? "",
    event.destination?.domain ?? event.destination?.ip ?? "",
    event.file?.classification ?? event.file?.extension ?? "",
    event.usb?.deviceIdHash ?? event.usb?.serialHash ?? "",
    typeof event.metadata.alertTitle === "string" ? event.metadata.alertTitle : "",
  ]
    .join("|")
    .toLowerCase();
  return createHash("sha256").update(raw).digest("hex");
}

function highestSeverity(left: TelemetrySeverity, right: TelemetrySeverity) {
  return severityRank[right] > severityRank[left] ? right : left;
}

export async function listOperationalAlerts(
  scope: EntityScope,
  limit = 10_000,
  snapshot?: EndpointSnapshot,
): Promise<OperationalAlertCenterData> {
  let events: NormalizedTelemetryEvent[];
  let agents: ManagedAgentRecord[];
  let incidents: InsiderIncident[];
  if (snapshot) {
    events = snapshot.events.slice(0, limit);
    agents = snapshot.agents;
    incidents = snapshot.incidents;
  } else {
    [events, agents, incidents] = await Promise.all([
      getInsiderRiskRepository().listTelemetryEvents(scope, limit),
      getAgentControlPlaneRepository().listAgents(scope, 500),
      getInsiderRiskRepository().listIncidents(scope),
    ]);
  }
  const stateRows = await loadOperationalAlertStates(scope);
  const states = new Map(stateRows.map((row) => [row.fingerprint, row]));
  const groups = new Map<string, OperationalAlert>();
  const observedWindows = new Map<string, Set<number>>();
  const now = Date.now();

  for (const event of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    if (!alertWorthy(event)) continue;
    const observedAt = new Date(event.occurredAt).getTime();
    if (!Number.isFinite(observedAt) || observedAt > now || now - observedAt > ALERT_RETENTION_MS) continue;
    const fingerprint = stableFingerprint(event);
    const window = alertWindow(event);
    const windows = observedWindows.get(fingerprint) ?? new Set<number>();
    const state = states.get(fingerprint);
    const agent = agents.find((item) => item.deviceId === event.deviceId);
    const existing = groups.get(fingerprint);
    if (!existing) {
      groups.set(fingerprint, {
        fingerprint,
        title: eventTitle(event),
        summary: eventDetail(event),
        severity: event.severity,
        status: state?.status ?? "new",
        occurrenceCount: 1,
        firstObservedAt: event.occurredAt,
        lastObservedAt: event.occurredAt,
        userId: event.userId,
        deviceId: event.deviceId,
        agentId: agent?.id,
        processName: event.process?.name,
        destination: event.destination?.domain ?? event.destination?.ip,
        fileName: event.file?.name,
        usbLabel: [event.usb?.vendor, event.usb?.product].filter(Boolean).join(" ") || undefined,
        ownerId: state?.owner_id ?? undefined,
        note: state?.note ?? undefined,
        suppressedUntil: state?.suppressed_until ?? undefined,
        incidentId: state?.incident_id ?? incidents.find((incident) => incident.eventIds.includes(event.eventId))?.id,
        eventIds: [event.eventId],
        correlationIds: [event.correlationId],
        source: event.source,
        truthState: event.truthState,
        evidenceAvailability: "legacy",
        responseState: "unavailable",
      });
      windows.add(window);
      observedWindows.set(fingerprint, windows);
      continue;
    }
    if (!windows.has(window)) {
      existing.occurrenceCount += 1;
      windows.add(window);
      observedWindows.set(fingerprint, windows);
    }
    existing.lastObservedAt = event.occurredAt;
    existing.severity = highestSeverity(existing.severity, event.severity);
    existing.truthState = event.truthState;
    if (existing.eventIds.length < 100) existing.eventIds.push(event.eventId);
    if (!existing.correlationIds.includes(event.correlationId) && existing.correlationIds.length < 50) {
      existing.correlationIds.push(event.correlationId);
    }
  }

  const eventById = new Map(events.map((event) => [event.eventId, event]));
  const alertEventIds = [...groups.values()].flatMap((alert) => alert.eventIds);
  const evidenceModels = await listAlertDetectionEvidenceReadModels(scope, alertEventIds, events);
  const evidenceByAlertEventId = new Map(evidenceModels.map((model) => [model.evidence.alertEventId, model]));
  const agentById = new Map(agents.map((agent) => [agent.id, agent]));

  const alerts = [...groups.values()]
    .map((alert) => {
      const model = [...alert.eventIds]
        .reverse()
        .map((eventId) => evidenceByAlertEventId.get(eventId))
        .find(Boolean);
      if (model) {
        const detectionEvidence = buildOperationalAlertEvidenceSummary(model);
        const agent = alert.agentId ? agentById.get(alert.agentId) : undefined;
        const responseTargetReady = Boolean(
          detectionEvidence.exactProcessTarget && agent && exactProcessResponseCompatibility(agent).compatible,
        );
        return {
          ...alert,
          evidenceAvailability: "structured" as const,
          detectionEvidence,
          responseState: responseTargetReady ? ("not_requested" as const) : ("unavailable" as const),
        };
      }
      const alertEvent = [...alert.eventIds]
        .reverse()
        .map((eventId) => eventById.get(eventId))
        .find(Boolean);
      return {
        ...alert,
        evidenceAvailability: alertEvent ? evidenceAvailabilityForAlert(alertEvent) : ("legacy" as const),
        responseState: "unavailable" as const,
      };
    })
    .map((alert) =>
      alert.status === "suppressed" && alert.suppressedUntil && new Date(alert.suppressedUntil).getTime() <= now
        ? { ...alert, status: "new" as const, suppressedUntil: undefined }
        : alert,
    )
    .sort((left, right) => {
      const stateOrder = (value: OperationalAlertStatus) =>
        value === "new"
          ? 0
          : value === "investigating"
            ? 1
            : value === "acknowledged"
              ? 2
              : value === "suppressed"
                ? 3
                : 4;
      return (
        stateOrder(left.status) - stateOrder(right.status) ||
        severityRank[right.severity] - severityRank[left.severity] ||
        right.lastObservedAt.localeCompare(left.lastObservedAt)
      );
    });

  return {
    generatedAt: new Date().toISOString(),
    source: "Native Agent telemetry + PostgreSQL alert state",
    alerts,
    summary: {
      total: alerts.length,
      open: alerts.filter((alert) => !["resolved", "suppressed"].includes(alert.status)).length,
      critical: alerts.filter((alert) => alert.severity === "critical" && alert.status !== "resolved").length,
      high: alerts.filter((alert) => alert.severity === "high" && alert.status !== "resolved").length,
      investigating: alerts.filter((alert) => alert.status === "investigating").length,
      resolved: alerts.filter((alert) => alert.status === "resolved").length,
      suppressed: alerts.filter((alert) => alert.status === "suppressed").length,
    },
  };
}

export async function updateOperationalAlert(input: {
  scope: EntityScope;
  fingerprint: string;
  status: OperationalAlertStatus;
  actorId: string;
  ownerId?: string;
  note?: string;
  suppressedUntil?: string;
  incidentId?: string;
  correlationId: string;
}) {
  const now = new Date().toISOString();
  const row = await upsertOperationalAlertState({
    scope: input.scope,
    fingerprint: input.fingerprint,
    status: input.status,
    ownerId: input.ownerId,
    note: input.note,
    suppressedUntil: input.suppressedUntil,
    incidentId: input.incidentId,
    observedAt: now,
  });
  const audit: SecurityAuditEvent = {
    ...input.scope,
    id: `audit_alert_${randomUUID()}`,
    type: "operational.alert.state_changed",
    actorId: input.actorId,
    actorType: "user",
    targetId: input.fingerprint,
    correlationId: input.correlationId,
    occurredAt: now,
    outcome: "success",
    details: { status: input.status, ownerId: input.ownerId ?? null, incidentId: input.incidentId ?? null },
  };
  await getInsiderRiskRepository().createAuditEvent(audit);
  return row;
}
