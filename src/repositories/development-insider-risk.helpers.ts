import type { EntityScope } from "@/types/tenancy";
import type { InsiderRiskStoreState, NormalizedTelemetryEvent } from "@/types/insider-risk";

export const emptyState = (): InsiderRiskStoreState => ({
  telemetryEvents: [],
  telemetryProcessing: [],
  detections: [],
  riskAssessments: [],
  incidents: [],
  evidence: [],
  responseActions: [],
  auditEvents: [],
  sessions: [],
  detectionEvidence: [],
});

export function sameScope(value: EntityScope, scope: EntityScope) {
  return (
    value.tenantId === scope.tenantId &&
    value.organizationId === scope.organizationId &&
    value.environmentId === scope.environmentId
  );
}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function immutableEvent(event: NormalizedTelemetryEvent) {
  const { ingestedAt: _ingestedAt, ...immutable } = event;
  return immutable;
}
export function removeSimulatedScenario(
  current: InsiderRiskStoreState,
  scope: EntityScope,
  scenarioId?: string,
): InsiderRiskStoreState {
  const isTargetEvent = (event: NormalizedTelemetryEvent) =>
    sameScope(event, scope) &&
    event.truthState === "simulated" &&
    (!scenarioId || event.simulatedScenarioId === scenarioId);
  const eventIds = new Set(current.telemetryEvents.filter(isTargetEvent).map((item) => item.eventId));
  const detectionIds = new Set(current.detections.filter((item) => eventIds.has(item.eventId)).map((item) => item.id));
  const incidentIds = new Set(
    current.incidents.filter((item) => item.eventIds.some((eventId) => eventIds.has(eventId))).map((item) => item.id),
  );
  return {
    ...current,
    telemetryEvents: current.telemetryEvents.filter((item) => !eventIds.has(item.eventId)),
    detections: current.detections.filter((item) => !detectionIds.has(item.id)),
    riskAssessments: current.riskAssessments.filter((item) => !item.eventIds.some((eventId) => eventIds.has(eventId))),
    incidents: current.incidents.filter((item) => !incidentIds.has(item.id)),
    evidence: current.evidence.filter((item) => !incidentIds.has(item.incidentId)),
    responseActions: current.responseActions.filter((item) => !incidentIds.has(item.incidentId)),
  };
}
