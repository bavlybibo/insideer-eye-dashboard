import type { AgentFleetStatus, ManagedAgent } from "@/types/agent-management";

export type FleetSort = "attention" | "heartbeat" | "health" | "queue" | "version" | "recent";

export function sortFleet(rows: ManagedAgent[], sort: FleetSort) {
  return [...rows].sort((a, b) => {
    if (sort === "attention") {
      const rank: Record<AgentFleetStatus, number> = {
        offline: 6,
        attention: 5,
        outdated: 4,
        enrolling: 3,
        unenrolled: 2,
        healthy: 1,
      };
      return rank[b.status] - rank[a.status] || a.healthScore - b.healthScore;
    }
    if (sort === "heartbeat")
      return (b.heartbeatAgeSeconds ?? Number.MAX_SAFE_INTEGER) - (a.heartbeatAgeSeconds ?? Number.MAX_SAFE_INTEGER);
    if (sort === "health") return a.healthScore - b.healthScore;
    if (sort === "queue") return b.queuedTelemetryEvents - a.queuedTelemetryEvents;
    if (sort === "version")
      return a.version.localeCompare(b.version, undefined, { numeric: true, sensitivity: "base" });
    return (b.lastHeartbeatAt ?? "").localeCompare(a.lastHeartbeatAt ?? "");
  });
}
