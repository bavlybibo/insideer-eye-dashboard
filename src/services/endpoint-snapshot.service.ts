import "server-only";
import { calculateAgentStatus } from "@/lib/agents/status";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { InsiderIncident, NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export type EndpointSnapshot = {
  agents: ManagedAgentRecord[];
  events: NormalizedTelemetryEvent[];
  incidents: InsiderIncident[];
  observedAt: string;
};

type EndpointSnapshotCacheEntry = {
  expiresAt: number;
  limit: number;
  promise: Promise<EndpointSnapshot>;
};

// Scope-aware and intentionally tiny: this is only a navigation hot cache,
// not a reporting cache. It deduplicates concurrent/rapid reads while keeping
// the operator view near-real-time.
const endpointSnapshotCache = new Map<string, EndpointSnapshotCacheEntry>();
const ENDPOINT_SNAPSHOT_CACHE_MS = 2_500;
const ENDPOINT_SNAPSHOT_CACHE_MAX = 16;

function cacheKey(scope: EntityScope) {
  return [
    scope.tenantId,
    scope.organizationId,
    scope.environmentId,
    scope.workspaceId ?? "",
    scope.siteId ?? "",
  ].join("|");
}

function trimCache(now: number) {
  for (const [key, entry] of endpointSnapshotCache) {
    if (entry.expiresAt <= now) endpointSnapshotCache.delete(key);
  }
  while (endpointSnapshotCache.size > ENDPOINT_SNAPSHOT_CACHE_MAX) {
    const oldest = endpointSnapshotCache.keys().next().value as string | undefined;
    if (!oldest) break;
    endpointSnapshotCache.delete(oldest);
  }
}

export async function getEndpointSnapshot(
  scope: EntityScope,
  limit = 2_000,
): Promise<EndpointSnapshot> {
  const now = Date.now();
  const key = cacheKey(scope);
  const cached = endpointSnapshotCache.get(key);
  if (cached && cached.expiresAt > now && cached.limit >= limit) {
    const snapshot = await cached.promise;
    return snapshot.events.length > limit
      ? { ...snapshot, events: snapshot.events.slice(0, limit) }
      : snapshot;
  }

  const promise = Promise.all([
    getAgentControlPlaneRepository().listAgents(scope, 500),
    getInsiderRiskRepository().listTelemetryEvents(scope, limit),
    getInsiderRiskRepository().listIncidents(scope),
  ]).then(([agents, events, incidents]) => {
    // No heartbeat arrives to mark a disconnected endpoint offline.
    const observed = new Date();
    return {
      agents: agents.map((agent) => ({ ...agent, status: calculateAgentStatus(agent, observed) })),
      events,
      incidents,
      observedAt: observed.toISOString(),
    };
  });

  endpointSnapshotCache.set(key, {
    expiresAt: now + ENDPOINT_SNAPSHOT_CACHE_MS,
    limit,
    promise,
  });
  trimCache(now);
  try {
    return await promise;
  } catch (error) {
    endpointSnapshotCache.delete(key);
    throw error;
  }
}
