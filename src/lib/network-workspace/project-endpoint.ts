import type { LiveNetworkPath } from "@/services/operational-views.service";
import type { NetworkWorkspaceRecord } from "@/types/network-workspace-read";
import { observationFreshness } from "@/lib/network-workspace/query";

export function projectEndpointNetwork(path: LiveNetworkPath, now: Date): NetworkWorkspaceRecord {
  if (path.sourceClass !== "AGENT_DERIVED") throw new Error("Endpoint source class must be explicit");
  return {
    key: JSON.stringify([path.scope.tenantId, path.scope.organizationId, path.scope.environmentId, path.sourceClass, path.id]), sourceClass: "AGENT_DERIVED", kind: "endpoint",
    observationId: path.id, originalObservationId: path.id, providerId: path.providerId, endpointState: path.state,
    agentId: path.sourceAgentId, observedAt: path.observedAt, receivedAt: path.receivedAt,
    freshness: observationFreshness(path.observedAt, path.receivedAt, now), truthState: path.truthState,
    completeness: path.truthState === "simulated" ? "simulated" : path.truthState === "partial" ? "partial" : "source_observed",
    title: path.destination, summary: `${path.processName} · ${path.protocol ?? "Protocol unknown"} · ${path.state}`,
    facts: [{ label: "Process", value: path.processName }, { label: "Endpoint", value: path.hostname ?? path.deviceId ?? "Not attributed" },
      { label: "Protocol", value: path.protocol ?? "Unknown" }, { label: "Local socket", value: `${path.localIp ?? "Unknown"}:${path.localPort ?? "—"}` },
      { label: "Remote port", value: String(path.remotePort ?? "—") }, { label: "Scope", value: "Endpoint-local socket observation; no network-wide capture authority" }],
    evidenceIds: [path.id], evidenceState: "NOT_APPLICABLE", relatedObservationIds: [], relatedObservationKeys: [],
    pivot: path.sourceAgentId ? { label: "Open Agent Detail", href: `/agents/${encodeURIComponent(path.sourceAgentId)}` } : undefined,
  };
}
