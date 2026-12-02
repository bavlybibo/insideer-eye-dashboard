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
  const failing = supported.some((sensor) => sensor.state === "error" || sensor.state === "degraded");
  if (failing || agent.lastError || agent.queuedTelemetryEvents > 0) return "delayed";
  if (!observing) return history ? "delayed" : "not_available";
  return matching && event.truthState === "provider_observed" && recent(event.ingestedAt) && recent(event.occurredAt)
    ? "streaming"
    : history
      ? "delayed"
      : "not_available";
}
