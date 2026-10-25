import type { ManagedAgentRecord, StoredAgentHeartbeat } from "@/types/agent-control-plane";

export type SessionPresenceViewState = "VALID_EMPTY" | "OBSERVED" | "STALE" | "DEGRADED" | "UNAVAILABLE" | "UNKNOWN";

export function sessionPresenceView(
  agent: Pick<ManagedAgentRecord, "os">,
  heartbeat: Pick<StoredAgentHeartbeat, "receivedAt" | "observedAt" | "sensors" | "sessionPresence"> | undefined,
  now = Date.now(),
  maximumAgeSeconds = 45,
) {
  const provider = agent.os === "linux" ? "linux_logind" : "windows_scm_wts";
  const sessions = heartbeat?.sessionPresence ?? [];
  const sensor = heartbeat?.sensors.find((item) => item.id === "session_presence");
  let state: SessionPresenceViewState = "UNKNOWN";
  const dates = [heartbeat?.receivedAt, heartbeat?.observedAt, sensor?.lastObservedAt];
  const observed = dates.map((date) => date ? Date.parse(date) : Number.NaN);
  if (!heartbeat || observed.some((date) => !Number.isFinite(date) || date > now + 300000)) state = "UNKNOWN";
  else if (observed.some((date) => now - date > maximumAgeSeconds * 1000)) state = "STALE";
  else if (!sensor || sensor.state === "starting" || sensor.quality?.coverage === "unknown") state = "UNKNOWN";
  else if (["disabled", "not_supported", "error"].includes(sensor.state) || sensor.quality?.coverage === "unavailable") state = "UNAVAILABLE";
  else if (sensor.state === "degraded" || sensor.quality?.coverage === "partial" || (sensor.quality?.droppedEvents ?? 0) > 0) state = "DEGRADED";
  else if (sensor.state === "active" && sensor.quality?.coverage === "full" && sensor.quality.provider === provider
    && sessions.every((session) => session.provider === provider)) state = sessions.length ? "OBSERVED" : "VALID_EMPTY";
  const label = state === "VALID_EMPTY" ? "No session observed in complete provider scope"
    : state === "OBSERVED" ? `${sessions.length} observed session${sessions.length === 1 ? "" : "s"}`
    : state === "STALE" ? "Session observation is stale"
    : state === "DEGRADED" ? "Session visibility is partial"
    : state === "UNAVAILABLE" ? "Session provider unavailable" : "Session presence unknown";
  return { state, label, provider, sessions, coverage: sensor?.quality?.coverage ?? "unknown", providerState: sensor?.state ?? "not_reported" };
}
