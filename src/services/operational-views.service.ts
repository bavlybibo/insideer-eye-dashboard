import "server-only";
import { getAgentControlPlaneConfig } from "@/lib/agents/config";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { getEndpointSnapshot, isAgentSelfNoise, isExplicitDetectionEvent, relativeTime } from "@/services/endpoint-intelligence.shared";
import { listOperationalAlerts } from "@/services/operational-alert.service";
import type { AgentCommand, ManagedAgentRecord } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent, SecurityAuditEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export type LiveApplication = {
  name: string;
  running: boolean;
  starts: number;
  stops: number;
  devices: number;
  users: number;
  userIds: string[];
  deviceIds: string[];
  networkPaths: number;
  elevatedSignals: number;
  privilegedObserved: boolean;
  foregroundObserved: boolean;
  signatureStatus?: string;
  publisher?: string;
  sha256?: string;
  firstSeenAt: string;
  lastSeenAt: string;
};

export function buildLiveApplications(snapshot: Awaited<ReturnType<typeof getEndpointSnapshot>>) {
  const groups = new Map<string, { events: NormalizedTelemetryEvent[]; deviceIds: Set<string>; userIds: Set<string> }>();
  for (const event of snapshot.events) {
    if (!["process_start", "process_stop", "network_connection", "network_listener", "foreground_application_changed", "alert_raised"].includes(event.eventType) || !event.process?.name) continue;
    if (isAgentSelfNoise(event)) continue;
    const key = event.process.name.toLowerCase();
    const group = groups.get(key) ?? { events: [], deviceIds: new Set<string>(), userIds: new Set<string>() };
    group.events.push(event);
    if (event.deviceId) group.deviceIds.add(event.deviceId);
    if (event.userId) group.userIds.add(event.userId);
    groups.set(key, group);
  }
  const applications: LiveApplication[] = [...groups.entries()].map(([name, group]) => {
    const sorted = group.events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const processEvents = sorted.filter((event) => ["process_start", "process_stop"].includes(event.eventType));
    const latestProcess = processEvents[0];
    return {
      name: sorted[0]?.process?.name ?? name,
      running: latestProcess?.eventType === "process_start",
      starts: processEvents.filter((event) => event.eventType === "process_start").length,
      stops: processEvents.filter((event) => event.eventType === "process_stop").length,
      devices: group.deviceIds.size,
      users: group.userIds.size,
      userIds: [...group.userIds].sort(),
      deviceIds: [...group.deviceIds].sort(),
      networkPaths: sorted.filter((event) => event.eventType === "network_connection" || event.eventType === "network_listener").length,
      elevatedSignals: sorted.filter((event) => isExplicitDetectionEvent(event)).length,
      privilegedObserved: sorted.some((event) => event.process?.privileged === true),
      foregroundObserved: sorted.some((event) => event.process?.foreground === true || event.eventType === "foreground_application_changed"),
      signatureStatus: sorted.find((event) => event.process?.signatureStatus)?.process?.signatureStatus,
      publisher: sorted.find((event) => event.process?.publisher)?.process?.publisher,
      sha256: sorted.find((event) => event.process?.sha256)?.process?.sha256,
      firstSeenAt: sorted.at(-1)?.occurredAt ?? snapshot.observedAt,
      lastSeenAt: sorted[0]?.occurredAt ?? snapshot.observedAt,
    };
  }).sort((a, b) => Number(b.running) - Number(a.running) || b.lastSeenAt.localeCompare(a.lastSeenAt));
  return {
    generatedAt: snapshot.observedAt,
    observation: {
      agentCount: snapshot.agents.length,
      connectedAgents: snapshot.agents.filter((agent) => !["offline", "enrolling", "unenrolled"].includes(agent.status)).length,
      telemetryEvents: snapshot.events.length,
    },
    applications,
    summary: {
      total: applications.length,
      running: applications.filter((item) => item.running).length,
      privileged: applications.filter((item) => item.privilegedObserved).length,
      elevated: applications.filter((item) => item.elevatedSignals > 0).length,
      foreground: applications.filter((item) => item.foregroundObserved).length,
      signed: applications.filter((item) => item.signatureStatus?.toLowerCase() === "valid").length,
    },
  };
}

export async function getLiveApplications(scope: EntityScope) {
  return buildLiveApplications(await getEndpointSnapshot(scope, 3_000));
}

export type LiveNetworkPath = {
  id: string;
  destination: string;
  processName: string;
  pid?: number;
  userId?: string;
  deviceId?: string;
  hostname?: string;
  category?: string;
  approved?: boolean;
  localIp?: string;
  localPort?: number;
  remotePort?: number;
  port?: number;
  protocol?: string;
  direction?: string;
  addressScope?: string;
  state: "connection" | "listener";
  severity: string;
  observedAt: string;
};

export function buildLiveNetwork(snapshot: Awaited<ReturnType<typeof getEndpointSnapshot>>) {
  const paths: LiveNetworkPath[] = snapshot.events
    .filter((event) => ["network_connection", "network_listener"].includes(event.eventType) && !isAgentSelfNoise(event))
    .map((event) => {
      const listener = event.eventType === "network_listener";
      return {
        id: event.eventId,
        destination: listener
          ? `${event.destination?.localIp ?? "0.0.0.0"}:${event.destination?.localPort ?? "?"}`
          : event.destination?.domain ?? event.destination?.ip ?? "Unknown destination",
        processName: event.process?.name ?? "Unknown process",
        pid: event.process?.pid,
        userId: event.userId,
        deviceId: event.deviceId,
        hostname: snapshot.agents.find((agent) => agent.deviceId === event.deviceId)?.hostname,
        category: event.destination?.category,
        approved: event.destination?.approved,
        localIp: event.destination?.localIp,
        localPort: event.destination?.localPort,
        remotePort: event.destination?.remotePort,
        port: listener ? event.destination?.localPort : event.destination?.remotePort,
        protocol: event.destination?.protocol,
        direction: event.destination?.direction,
        addressScope: event.destination?.addressScope,
        state: listener ? "listener" as const : "connection" as const,
        severity: event.severity,
        observedAt: event.occurredAt,
      };
    });
  const connections = paths.filter((path) => path.state === "connection");
  const listeners = paths.filter((path) => path.state === "listener");
  const destinations = new Set(connections.map((path) => path.destination));
  const processes = new Set(paths.map((path) => path.processName));
  return {
    generatedAt: snapshot.observedAt,
    paths,
    summary: {
      events: paths.length,
      connections: connections.length,
      listeners: listeners.length,
      destinations: destinations.size,
      processes: processes.size,
      unapproved: connections.filter((path) => path.approved === false).length,
      elevated: paths.filter((path) => ["high", "critical"].includes(path.severity)).length,
      publicDestinations: connections.filter((path) => path.addressScope === "public").length,
    },
  };
}

export async function getLiveNetwork(scope: EntityScope) {
  return buildLiveNetwork(await getEndpointSnapshot(scope, 3_000));
}


export async function getLiveTelemetry(scope: EntityScope) {
  const snapshot = await getEndpointSnapshot(scope, 5_000);
  return {
    generatedAt: snapshot.observedAt,
    events: snapshot.events,
    summary: {
      total: snapshot.events.length,
      processes: snapshot.events.filter((event) => event.eventType.startsWith("process_")).length,
      files: snapshot.events.filter((event) => event.eventType.startsWith("file_") || event.eventType === "bulk_directory_copy").length,
      network: snapshot.events.filter((event) => event.eventType === "network_connection").length,
      usb: snapshot.events.filter((event) => event.eventType.startsWith("usb_")).length,
      alerts: snapshot.events.filter((event) => event.eventType === "alert_raised").length,
    },
  };
}

export async function getLivePolicies(scope: EntityScope) {
  const repository = getAgentControlPlaneRepository();
  const agents = await repository.listAgents(scope, 500);
  const groups = new Map<string, ManagedAgentRecord[]>();
  for (const agent of agents) {
    const key = `${agent.policyId}:${agent.policyVersion}`;
    const group = groups.get(key) ?? [];
    group.push(agent);
    groups.set(key, group);
  }
  const policies = await Promise.all([...groups.entries()].map(async ([key, assigned]) => {
    const sample = assigned[0];
    const document = sample ? await repository.getPolicy(scope, sample.id) : null;
    return {
      key,
      id: sample?.policyId ?? key,
      version: sample?.policyVersion ?? "unknown",
      assignedDevices: assigned.length,
      acknowledged: assigned.filter((agent) => agent.policyState === "acknowledged").length,
      pending: assigned.filter((agent) => agent.policyState === "pending").length,
      failed: assigned.filter((agent) => agent.policyState === "failed").length,
      lastObservedAt: assigned.map((agent) => agent.updatedAt).sort().at(-1) ?? new Date().toISOString(),
      document,
      agents: assigned.map((agent) => ({ id: agent.id, deviceId: agent.deviceId, hostname: agent.hostname, os: agent.os, state: agent.policyState })),
    };
  }));
  return { generatedAt: new Date().toISOString(), policies };
}

type AuditRow = { record: unknown };
export async function getLiveAudit(scope: EntityScope) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<AuditRow[]>`
    select record from security_audit_events
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
    order by occurred_at desc
    limit 1000
  `);
  const events = rows.map((row) => row.record as SecurityAuditEvent);
  return {
    generatedAt: new Date().toISOString(),
    events,
    summary: {
      total: events.length,
      success: events.filter((event) => event.outcome === "success").length,
      pending: events.filter((event) => event.outcome === "pending").length,
      failure: events.filter((event) => event.outcome === "failure").length,
      actors: new Set(events.map((event) => event.actorId).filter(Boolean)).size,
    },
  };
}

export async function getLiveNotifications(scope: EntityScope) {
  const repository = getAgentControlPlaneRepository();
  const [snapshot, commands] = await Promise.all([
    getEndpointSnapshot(scope, 2_000),
    repository.listCommands(scope, undefined, 300),
  ]);
  const alerts = await listOperationalAlerts(scope, snapshot.events.length, snapshot);
  const incidents = snapshot.incidents;
  const items = [
    ...alerts.alerts.filter((alert) => !["resolved", "suppressed"].includes(alert.status)).map((alert) => ({
      id: `alert:${alert.fingerprint}`,
      kind: "alert" as const,
      title: alert.title,
      detail: `${alert.summary} · ${alert.occurrenceCount} signal window${alert.occurrenceCount === 1 ? "" : "s"}`,
      tone: alert.severity === "critical" ? "danger" as const : ["high", "medium"].includes(alert.severity) ? "warning" as const : "info" as const,
      occurredAt: alert.lastObservedAt,
      href: `/alerts?selected=${alert.fingerprint}`,
    })),
    ...incidents.filter((incident) => incident.status !== "resolved").map((incident) => ({
      id: `incident:${incident.id}`,
      kind: "incident" as const,
      title: incident.title,
      detail: incident.summary,
      tone: incident.severity === "critical" ? "danger" as const : incident.severity === "high" ? "warning" as const : "info" as const,
      occurredAt: incident.updatedAt,
      href: `/incidents?selected=${incident.id}`,
    })),
    ...commands.filter((command) => ["approval_pending", "failed", "verifying"].includes(command.state)).map((command: AgentCommand) => ({
      id: `command:${command.id}`,
      kind: "command" as const,
      title: `${command.commandType.replaceAll("_", " ")} · ${command.state.replaceAll("_", " ")}`,
      detail: command.failureReason ?? command.reason,
      tone: command.state === "failed" ? "danger" as const : "warning" as const,
      occurredAt: command.updatedAt,
      href: `/agents?command=${command.id}`,
    })),
  ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return {
    generatedAt: new Date().toISOString(),
    items,
    summary: {
      unread: items.length,
      critical: items.filter((item) => item.tone === "danger").length,
      alerts: items.filter((item) => item.kind === "alert").length,
      incidents: items.filter((item) => item.kind === "incident").length,
      commands: items.filter((item) => item.kind === "command").length,
    },
  };
}

export async function getLiveSituation(scope: EntityScope) {
  const snapshot = await getEndpointSnapshot(scope, 3_000);
  const alerts = await listOperationalAlerts(scope, snapshot.events.length, snapshot);
  const applications = buildLiveApplications(snapshot);
  const network = buildLiveNetwork(snapshot);
  return {
    generatedAt: snapshot.observedAt,
    freshnessSeconds: getAgentControlPlaneConfig().heartbeatHealthySeconds,
    agents: snapshot.agents,
    alerts,
    applications: applications.summary,
    network: network.summary,
    incidents: snapshot.incidents,
    recentEvents: snapshot.events.slice(0, 20),
    relativeTime,
  };
}


export async function getLiveApplication(scope: EntityScope, name: string) {
  const data = await getLiveApplications(scope);
  return data.applications.find((application) => application.name.toLowerCase() === decodeURIComponent(name).toLowerCase()) ?? null;
}

export async function getLivePolicy(scope: EntityScope, key: string) {
  const data = await getLivePolicies(scope);
  return data.policies.find((policy) => policy.key === decodeURIComponent(key) || policy.id === decodeURIComponent(key)) ?? null;
}

export async function getLiveSearch(scope: EntityScope, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return { generatedAt: new Date().toISOString(), query, results: [] as Array<{ id: string; kind: string; title: string; detail: string; href: string }> };
  const [snapshot, alerts] = await Promise.all([
    getEndpointSnapshot(scope, 4_000),
    listOperationalAlerts(scope, 4_000),
  ]);
  const applications = buildLiveApplications(snapshot);
  const network = buildLiveNetwork(snapshot);
  const results: Array<{ id: string; kind: string; title: string; detail: string; href: string }> = [];
  for (const agent of snapshot.agents) {
    const text = [agent.hostname, agent.deviceId, agent.owner, agent.departmentName, agent.siteName].join(" ").toLowerCase();
    if (text.includes(needle)) results.push({ id: agent.id, kind: "Device", title: agent.hostname, detail: `${agent.deviceId} · ${agent.status} · ${agent.siteName}`, href: `/devices/${encodeURIComponent(agent.deviceId)}` });
  }
  const users = new Set(snapshot.events.map((event) => event.userId).filter((value): value is string => Boolean(value)));
  for (const userId of users) if (userId.toLowerCase().includes(needle)) results.push({ id: userId, kind: "User", title: userId, detail: "Endpoint-observed identity", href: `/users/${encodeURIComponent(userId)}` });
  for (const alert of alerts.alerts) {
    const text = [alert.title, alert.summary, alert.userId, alert.deviceId, alert.processName, alert.destination].filter(Boolean).join(" ").toLowerCase();
    if (text.includes(needle)) results.push({ id: alert.fingerprint, kind: "Alert", title: alert.title, detail: `${alert.severity} · ${alert.status} · ${alert.occurrenceCount} signal window(s)`, href: `/alerts/${encodeURIComponent(alert.fingerprint)}` });
  }
  for (const application of applications.applications) if (application.name.toLowerCase().includes(needle)) results.push({ id: application.name, kind: "Application", title: application.name, detail: `${application.running ? "Running" : "Stopped"} · ${application.starts} starts`, href: `/applications/${encodeURIComponent(application.name)}` });
  for (const path of network.paths.slice(0, 2_000)) {
    const text = [path.destination, path.processName, path.hostname, path.userId].filter(Boolean).join(" ").toLowerCase();
    if (text.includes(needle)) results.push({ id: path.id, kind: "Network", title: path.destination, detail: `${path.processName} · ${path.hostname ?? path.deviceId ?? "endpoint"}`, href: "/network/connections" });
  }
  return { generatedAt: snapshot.observedAt, query, results: results.slice(0, 200) };
}

