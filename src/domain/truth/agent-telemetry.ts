import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

// A queue timestamp describes pending delivery, not successful ingestion. Use only
// a server-persisted event in this exact scope/device and the existing liveness window.
export function projectAgentTelemetry(
  agent: ManagedAgentRecord,
  event: NormalizedTelemetryEvent | null,
  now: Date,
  maximumAgeSeconds: number,
): ManagedAgentRecord["telemetryState"] {
  const recent = (value: string | undefined) => {
    const age = now.getTime() - Date.parse(value ?? "");
    return Number.isFinite(age) && age >= 0 && age <= maximumAgeSeconds * 1000;
  };
  const matching =
    event !== null &&
    event.tenantId === agent.tenantId &&
    event.organizationId === agent.organizationId &&
    event.environmentId === agent.environmentId &&
    event.deviceId === agent.deviceId &&
    event.truthState !== "simulated";
  const history = matching && Number.isFinite(Date.parse(event.ingestedAt));
  if (!agent.enabled || !recent(agent.lastHeartbeatAt))
    return history || agent.queuedTelemetryEvents > 0 ? "delayed" : "not_available";
  const supported = agent.sensorStates.filter((sensor) => sensor.supported);
  if (supported.length && supported.every((sensor) => sensor.state === "disabled")) return "disabled";
  const observing = supported.some((sensor) => sensor.state === "active");
  // A degraded optional provider is a collection-health issue, not evidence of failed delivery.
  if (agent.lastError) return "delayed";
  if (!observing) return history ? "delayed" : "not_available";
  // Partial collection can deliver current evidence. This state does not promote its coverage or actor truth.
  return matching &&
    ["provider_observed", "partial"].includes(event.truthState) &&
    recent(event.ingestedAt) &&
    recent(event.occurredAt)
    ? "streaming"
    : history || agent.queuedTelemetryEvents > 0
      ? "delayed"
      : "not_available";
}

export function updateLastEvent(
  event: NormalizedTelemetryEvent,
  current: { at?: string; userId?: string; userDisplayName?: string },
) {
  if (!current.at || event.occurredAt > current.at) current.at = event.occurredAt;
  if (event.eventType === "behavior_coverage_report") return;
  if (event.userId?.trim()) current.userId = event.userId.trim();
  const displayName =
    typeof event.metadata.userDisplayName === "string" ? event.metadata.userDisplayName.trim() : undefined;
  if (displayName) current.userDisplayName = displayName;
}
