import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { listOperationalAlerts } from "@/services/operational-alert.service";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.shared";
import { buildLiveNetwork, getLiveNetwork } from "@/services/operational-views.service";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export type LiveNetworkDomain = {
  id: string;
  destination: string;
  category?: string;
  approved?: boolean;
  events: number;
  processes: string[];
  devices: string[];
  users: string[];
  ports: number[];
  elevated: number;
  firstObservedAt: string;
  lastObservedAt: string;
};

export async function getLiveNetworkDomains(scope: EntityScope) {
  const network = await getLiveNetwork(scope);
  const groups = new Map<string, LiveNetworkDomain>();
  for (const path of [...network.paths].sort((a, b) => a.observedAt.localeCompare(b.observedAt))) {
    const key = path.destination.toLowerCase();
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        id: encodeURIComponent(path.destination),
        destination: path.destination,
        category: path.category,
        approved: path.approved,
        events: 1,
        processes: [path.processName],
        devices: path.deviceId ? [path.deviceId] : [],
        users: path.userId ? [path.userId] : [],
        ports: path.port ? [path.port] : [],
        elevated: ["high", "critical"].includes(path.severity) ? 1 : 0,
        firstObservedAt: path.observedAt,
        lastObservedAt: path.observedAt,
      });
      continue;
    }
    existing.events += 1;
    existing.lastObservedAt = path.observedAt;
    if (!existing.processes.includes(path.processName)) existing.processes.push(path.processName);
    if (path.deviceId && !existing.devices.includes(path.deviceId)) existing.devices.push(path.deviceId);
    if (path.userId && !existing.users.includes(path.userId)) existing.users.push(path.userId);
    if (path.port && !existing.ports.includes(path.port)) existing.ports.push(path.port);
    if (["high", "critical"].includes(path.severity)) existing.elevated += 1;
    if (path.approved === false) existing.approved = false;
  }
  const domains = [...groups.values()].sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt));
  return {
    generatedAt: network.generatedAt,
    domains,
    summary: {
      total: domains.length,
      unapproved: domains.filter((domain) => domain.approved === false).length,
      elevated: domains.filter((domain) => domain.elevated > 0).length,
    },
  };
}

export async function getLiveNetworkDomain(scope: EntityScope, id: string) {
  const decoded = decodeURIComponent(id);
  const data = await getLiveNetworkDomains(scope);
  return data.domains.find((domain) => domain.id === id || domain.destination.toLowerCase() === decoded.toLowerCase()) ?? null;
}

export async function getLiveNetworkGraph(scope: EntityScope) {
  const network = await getLiveNetwork(scope);
  const nodes = new Map<string, { id: string; label: string; kind: "device" | "process" | "destination"; events: number }>();
  const edges = new Map<string, { id: string; source: string; target: string; events: number; lastObservedAt: string }>();
  for (const path of network.paths) {
    const deviceLabel = path.hostname ?? path.deviceId ?? "Unknown endpoint";
    const deviceId = `device:${path.deviceId ?? deviceLabel}`;
    const processId = `process:${path.processName.toLowerCase()}`;
    const destinationId = `destination:${path.destination.toLowerCase()}`;
    for (const node of [
      { id: deviceId, label: deviceLabel, kind: "device" as const },
      { id: processId, label: path.processName, kind: "process" as const },
      { id: destinationId, label: path.destination, kind: "destination" as const },
    ]) {
      const current = nodes.get(node.id);
      nodes.set(node.id, current ? { ...current, events: current.events + 1 } : { ...node, events: 1 });
    }
    for (const [source, target] of [[deviceId, processId], [processId, destinationId]] as const) {
      const id = `${source}->${target}`;
      const current = edges.get(id);
      edges.set(id, current
        ? { ...current, events: current.events + 1, lastObservedAt: path.observedAt > current.lastObservedAt ? path.observedAt : current.lastObservedAt }
        : { id, source, target, events: 1, lastObservedAt: path.observedAt });
    }
  }
  return {
    generatedAt: network.generatedAt,
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    nextCursor: undefined,
  };
}

export async function getLiveNetworkInvestigations(scope: EntityScope) {
  const alerts = await listOperationalAlerts(scope);
  const investigations = alerts.alerts
    .filter((alert) => Boolean(alert.destination) && !["resolved", "suppressed"].includes(alert.status))
    .map((alert) => ({
      id: alert.fingerprint,
      title: alert.title,
      summary: alert.summary,
      status: alert.status,
      priority: alert.severity,
      owner: alert.ownerId,
      destination: alert.destination,
      processName: alert.processName,
      deviceId: alert.deviceId,
      userId: alert.userId,
      occurrenceCount: alert.occurrenceCount,
      firstObservedAt: alert.firstObservedAt,
      lastObservedAt: alert.lastObservedAt,
      incidentId: alert.incidentId,
      href: `/alerts/${encodeURIComponent(alert.fingerprint)}`,
      source: "operational-alerts",
    }));
  return { generatedAt: alerts.generatedAt, investigations };
}

export function buildLiveNetworkSensors(agents: ManagedAgentRecord[]) {
  const sensors = agents.flatMap((agent) => agent.sensorStates
    .filter((sensor) => sensor.id === "network_attribution")
    .map((sensor) => ({
      sourceClass: "AGENT_DERIVED" as const,
      id: `${agent.id}:${sensor.id}`,
      agentId: agent.id,
      deviceId: agent.deviceId,
      hostname: agent.hostname,
      state: sensor.state,
      supported: sensor.supported,
      lastObservedAt: sensor.lastObservedAt ?? agent.lastEventAt ?? agent.lastHeartbeatAt,
      lastError: sensor.lastError,
      site: agent.siteName,
    })));
  return {
    generatedAt: new Date().toISOString(),
    sensors,
    summary: {
      total: sensors.length,
      active: sensors.filter((sensor) => sensor.state === "active").length,
      degraded: sensors.filter((sensor) => ["degraded", "error"].includes(sensor.state)).length,
      unsupported: sensors.filter((sensor) => !sensor.supported || sensor.state === "not_supported").length,
    },
  };
}


export async function getLiveNetworkSensors(scope: EntityScope) {
  const agents = await getAgentControlPlaneRepository().listAgents(scope, 500);
  return buildLiveNetworkSensors(agents);
}

export async function getLiveNetworkWorkspace(scope: EntityScope) {
  const snapshot = await getEndpointSnapshot(scope, 3_000);
  const alerts = await listOperationalAlerts(scope, snapshot.events.length, snapshot);
  return {
    data: buildLiveNetwork(snapshot),
    alerts,
    sensors: buildLiveNetworkSensors(snapshot.agents),
  };
}
