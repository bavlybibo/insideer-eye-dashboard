import { projectIndependentNetwork, exactNetworkScope } from "@/lib/network-workspace/project-network";
import { projectEndpointNetwork } from "@/lib/network-workspace/project-endpoint";
import type { LiveNetworkPath } from "@/services/operational-views.service";
import type { NetworkReadObservation } from "@/types/network-sensor";
import type { NetworkWorkspaceAccess, NetworkWorkspaceReadModel, WorkspaceProvider, WorkspaceProviderState } from "@/types/network-workspace-read";
import type { EntityScope } from "@/types/tenancy";

export type WorkspaceReadInput<T> = { state: WorkspaceProviderState; rows: readonly T[]; correlationState?: WorkspaceProviderState };
export function composeNetworkWorkspace(scope: EntityScope, endpoint: WorkspaceReadInput<LiveNetworkPath>, independent: WorkspaceReadInput<NetworkReadObservation>, access: NetworkWorkspaceAccess, now = new Date()): NetworkWorkspaceReadModel {
  const records: NetworkWorkspaceReadModel["records"] = [], providers: WorkspaceProvider[] = [
    { sourceClass: "AGENT_DERIVED", state: endpoint.state, rejected: 0 },
    { sourceClass: "NETWORK_SENSOR", state: independent.state, rejected: 0 },
    { sourceClass: "CORRELATED", state: independent.correlationState ?? independent.state, rejected: 0 },
  ];
  const sourceGroups = new Map<string, string>();
  const originals = new Map<string, string[]>();
  const endpointBound = Array.isArray(endpoint.rows) && endpoint.rows.length <= 3000;
  const networkBound = Array.isArray(independent.rows) && independent.rows.length <= 1000;
  if (!endpointBound) providers[0].state = "UNAVAILABLE";
  if (!networkBound) { providers[1].state = "UNAVAILABLE"; providers[2].state = "UNAVAILABLE"; }
  if (endpointBound && ["AVAILABLE", "DEGRADED"].includes(endpoint.state)) for (const path of endpoint.rows) {
    try {
      if (!exactNetworkScope(path.scope, scope) || !Number.isFinite(Date.parse(path.observedAt))) throw new Error("Invalid scoped endpoint read");
      records.push(projectEndpointNetwork(path, now));
    } catch { providers[0].rejected++; providers[0].state = "DEGRADED"; }
  }
  if (networkBound && ["AVAILABLE", "DEGRADED"].includes(independent.state)) for (const item of independent.rows) {
    try {
      const row = projectIndependentNetwork(item, scope, access, now);
      if (row && (row.sourceClass !== "CORRELATED" || ["AVAILABLE", "DEGRADED"].includes(providers[2].state))) {
        records.push(row);
        const group = JSON.stringify([scope.tenantId, scope.organizationId, scope.environmentId, item.identity.sensorId, item.sourceIdentity.sourceEpochId]);
        sourceGroups.set(row.key, group);
        const key = JSON.stringify([group, row.originalObservationId]);
        originals.set(key, [...new Set([...(originals.get(key) ?? []), row.key])]);
      }
    } catch { providers[1].rejected++; providers[1].state = "DEGRADED"; providers[2].state = "DEGRADED"; }
  }
  const seen = new Set<string>();
  const uniqueRecords = records.filter((row) => { if (seen.has(row.key)) return false; seen.add(row.key); return true; });
  const byKey = new Map(uniqueRecords.map((row) => [row.key, row]));
  for (const row of uniqueRecords) for (const original of row.relatedObservationIds) {
    const group = sourceGroups.get(row.key), candidates = group ? originals.get(JSON.stringify([group, original])) : undefined;
    if (candidates?.length !== 1 || candidates[0] === row.key) continue;
    const target = byKey.get(candidates[0]);
    if (target) {
      row.relatedObservationKeys.push(target.key);
      target.relatedObservationKeys.push(row.key);
    }
  }
  for (const row of uniqueRecords) row.relatedObservationKeys = [...new Set(row.relatedObservationKeys)];
  const agent = uniqueRecords.some((row) => row.sourceClass === "AGENT_DERIVED"), network = uniqueRecords.some((row) => row.sourceClass !== "AGENT_DERIVED");
  const health = uniqueRecords.filter((row) => row.kind === "sensor_health");
  const sensorState: NetworkWorkspaceReadModel["sensorState"] = independent.state === "DISABLED" ? "NETWORK_SENSOR_DISABLED"
    : independent.state === "NOT_CONFIGURED" ? "NO_NETWORK_SENSOR_CONFIGURED"
    : independent.state === "RESTRICTED" ? "NETWORK_SENSOR_RESTRICTED" : independent.state === "LOADING" ? "NETWORK_SENSOR_LOADING"
    : providers[1].state === "UNAVAILABLE" ? "NETWORK_SENSOR_UNAVAILABLE"
    : providers[1].state === "DEGRADED" || health.some((row) => ["degraded", "unavailable", "unknown"].includes(row.health?.sourceState ?? "unknown") || row.health?.providerState !== "active" || row.health?.queuePressure || row.health?.lossRecorded) ? "NETWORK_SENSOR_DEGRADED"
    : health.some((row) => row.freshness === "STALE" || row.health?.sourceState === "stale") || (network && uniqueRecords.filter((row) => row.sourceClass !== "AGENT_DERIVED").every((row) => row.freshness === "STALE")) ? "NETWORK_SENSOR_STALE"
    : network ? "NETWORK_SENSOR_AVAILABLE" : "NETWORK_SENSOR_NO_DATA";
  return { scope: { tenantId: scope.tenantId, organizationId: scope.organizationId, environmentId: scope.environmentId }, generatedAt: now.toISOString(), records: uniqueRecords, providers,
    visibility: agent && network ? "MIXED_PROVIDERS" : agent ? "AGENT_DERIVED_ONLY" : network ? "NETWORK_SENSOR_ONLY" : "NO_NETWORK_VISIBILITY", sensorState, alertPromotion: "DISABLED" };
}
