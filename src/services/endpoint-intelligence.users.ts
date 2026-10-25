import "server-only";

import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { AccessEvent, AssignedDeviceSummary, DirectoryUser, UserManagementData } from "@/types/user-management";
import {
  buildEndpointActivity,
  eventDetail,
  eventLocation,
  eventRisk,
  eventTitle,
  eventTone,
  humanizeIdentifier,
  initials,
  metadataString,
  minutesSince,
  relativeTime,
  riskLevel,
  safeEmail,
  type EndpointSnapshot,
} from "@/services/endpoint-intelligence.shared";

function eventUserId(event: NormalizedTelemetryEvent, agents: ManagedAgentRecord[]) {
  if (event.userId?.trim()) return event.userId.trim();
  const agent = agents.find((item) => item.deviceId === event.deviceId);
  if (agent && agent.owner !== "Unassigned") return `agent-owner:${agent.owner.toLowerCase().replace(/\s+/g, ".")}`;
  return undefined;
}

function buildAccessHistory(events: NormalizedTelemetryEvent[], agents: ManagedAgentRecord[]): AccessEvent[] {
  return events.slice(0, 40).map((event) => ({
    id: event.eventId,
    title: eventTitle(event),
    detail: eventDetail(event),
    location: eventLocation(event, agents),
    occurredAt: event.occurredAt,
    tone: eventTone(event),
  }));
}

function deviceSummary(agent: ManagedAgentRecord): AssignedDeviceSummary {
  const status: AssignedDeviceSummary["status"] = agent.status === "healthy"
    ? "healthy"
    : agent.status === "offline"
      ? "offline"
      : "attention";
  return { id: agent.deviceId, agentId: agent.id, hostname: agent.hostname, os: agent.os, status };
}

export function buildEndpointUsers(snapshot: EndpointSnapshot): DirectoryUser[] {
  const groups = new Map<string, NormalizedTelemetryEvent[]>();
  for (const event of snapshot.events) {
    const userId = eventUserId(event, snapshot.agents);
    if (!userId) continue;
    const group = groups.get(userId) ?? [];
    group.push(event);
    groups.set(userId, group);
  }

  for (const agent of snapshot.agents) {
    const alreadyRepresented = [...groups.values()].some((events) => events.some((event) => event.deviceId === agent.deviceId));
    if (alreadyRepresented) continue;
    const userId = agent.owner !== "Unassigned"
      ? `agent-owner:${agent.owner.toLowerCase().replace(/\s+/g, ".")}`
      : `endpoint:${agent.deviceId}`;
    groups.set(userId, []);
  }

  return [...groups.entries()].map(([userId, events]) => {
    const sortedEvents = [...events].sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
    const deviceIds = new Set(sortedEvents.map((event) => event.deviceId).filter((value): value is string => Boolean(value)));
    let userAgents = snapshot.agents.filter((agent) => deviceIds.has(agent.deviceId));
    if (!userAgents.length && userId.startsWith("endpoint:")) {
      userAgents = snapshot.agents.filter((agent) => `endpoint:${agent.deviceId}` === userId);
    }
    if (!userAgents.length && userId.startsWith("agent-owner:")) {
      userAgents = snapshot.agents.filter((agent) => `agent-owner:${agent.owner.toLowerCase().replace(/\s+/g, ".")}` === userId);
    }
    const userIncidents = snapshot.incidents.filter((incident) => incident.relatedUserId === userId || (incident.relatedDeviceId && deviceIds.has(incident.relatedDeviceId)));
    const name = metadataString(sortedEvents[0] ?? ({ metadata: {} } as NormalizedTelemetryEvent), "userDisplayName")
      ?? userAgents.find((agent) => agent.owner !== "Unassigned")?.owner
      ?? humanizeIdentifier(userId);
    const score = eventRisk(sortedEvents, userIncidents);
    const lastObservedAt = sortedEvents[0]?.occurredAt ?? userAgents.map((agent) => agent.lastHeartbeatAt).filter(Boolean).sort().at(-1);
    const activeApps = new Set(sortedEvents.filter((event) => event.eventType === "process_start").map((event) => event.process?.name).filter(Boolean));
    const privileged = sortedEvents.some((event) => event.process?.privileged === true);
    const department = userAgents[0]?.departmentName ?? "Endpoint Operations";
    const location = userAgents[0]?.siteName ?? "Managed environment";
    const activity = buildEndpointActivity(sortedEvents);
    const processCount = sortedEvents.filter((event) => event.eventType === "process_start").length;
    const dataCount = sortedEvents.filter((event) => event.eventType.startsWith("file_") || event.eventType === "bulk_directory_copy").length;
    const networkCount = sortedEvents.filter((event) => event.eventType === "network_connection").length;
    const usbCount = sortedEvents.filter((event) => event.eventType.startsWith("usb_")).length;

    return {
      id: userId,
      name,
      email: safeEmail(userId),
      initials: initials(name),
      role: "employee",
      roleLabel: "Endpoint user",
      employmentType: "employee",
      department,
      title: "Managed endpoint identity",
      manager: "Not reported",
      managerTitle: "Endpoint attribution only",
      managerInitials: "—",
      assignedDevices: userAgents.length,
      riskScore: score,
      riskLevel: riskLevel(score),
      lastActivity: relativeTime(lastObservedAt),
      lastActivityMinutes: minutesSince(lastObservedAt),
      status: userAgents.some((agent) => agent.status !== "offline") ? "active" : "inactive",
      location,
      phone: "Not reported",
      joinedAt: userAgents.map((agent) => agent.firstConnectedAt).sort()[0] ?? "Not reported",
      lastLogin: "Not reported by endpoint Agent",
      verified: false,
      privileged,
      permissions: {
        adminRoles: 0,
        systemPermissions: 0,
        securityRoles: 0,
        applicationAccess: activeApps.size,
      },
      devices: userAgents.map(deviceSummary),
      accessHistory: buildAccessHistory(sortedEvents, snapshot.agents),
      behaviorAssessment: {
        truthState: "provider_observed",
        source: "INSIDEER EYE Native Agent",
        calculatedAt: snapshot.observedAt,
        baselineWindow: "Current retained endpoint telemetry",
        peerGroup: "No peer inference; endpoint-only measurements",
        scoringVersion: "endpoint-observation-v1",
        sampleSize: sortedEvents.length,
        dataCompleteness: sortedEvents.length ? 92 : 35,
        limitations: [
          "Windows user attribution is endpoint-observed and is not a replacement for an authoritative identity directory.",
          "Running applications are inferred from the latest start/stop observation per process name.",
          "No screen, keyboard, clipboard, message or raw file content is collected.",
        ],
        metrics: [
          { id: "process", label: "Process starts", current: processCount, baseline: 0, peer: 0, expectedRange: { min: 0, max: Math.max(processCount, 1) }, unit: " events", explanation: "Privacy-safe process-name observations from assigned endpoints.", evidenceLabel: "Process telemetry", evidenceIds: sortedEvents.filter((event) => event.eventType === "process_start").slice(0, 20).map((event) => event.eventId) },
          { id: "data", label: "File operations", current: dataCount, baseline: 0, peer: 0, expectedRange: { min: 0, max: Math.max(dataCount, 1) }, unit: " events", explanation: "File metadata only; contents are never collected.", evidenceLabel: "Data movement telemetry", evidenceIds: sortedEvents.filter((event) => event.eventType.startsWith("file_") || event.eventType === "bulk_directory_copy").slice(0, 20).map((event) => event.eventId) },
          { id: "network", label: "Network paths", current: networkCount, baseline: 0, peer: 0, expectedRange: { min: 0, max: Math.max(networkCount, 1) }, unit: " events", explanation: "Process-to-destination metadata without packet content.", evidenceLabel: "Network attribution", evidenceIds: sortedEvents.filter((event) => event.eventType === "network_connection").slice(0, 20).map((event) => event.eventId) },
          { id: "usb", label: "USB changes", current: usbCount, baseline: 0, peer: 0, expectedRange: { min: 0, max: Math.max(usbCount, 1) }, unit: " events", explanation: "Connect/remove metadata with hashed device identifiers.", evidenceLabel: "USB telemetry", evidenceIds: sortedEvents.filter((event) => event.eventType.startsWith("usb_")).slice(0, 20).map((event) => event.eventId) },
        ],
      },
      endpointActivity: activity,
    } satisfies DirectoryUser;
  }).sort((left, right) => right.riskScore - left.riskScore || left.name.localeCompare(right.name));
}

export function endpointUserManagementData(snapshot: EndpointSnapshot): UserManagementData {
  const users = buildEndpointUsers(snapshot);
  const departments = [...new Set(users.map((user) => user.department))].sort();
  return {
    metadata: {
      mode: "agent",
      truthState: "live",
      label: "Endpoint-observed identity activity",
      detail: "Users, devices, applications, USB changes, file operations, network destinations and alerts are derived from the connected Native Agent. This is endpoint attribution, not an authoritative HR or directory source.",
      observedAt: snapshot.observedAt,
      directorySynchronizedAt: snapshot.events[0]?.ingestedAt ?? snapshot.observedAt,
      capabilities: { list: true, sync: false, invite: false, mutate: false, prepareActions: true, export: true },
    },
    summary: {
      totalUsers: users.length,
      totalUsersDelta: 0,
      itTeam: users.filter((user) => user.role === "it_admin" || user.role === "it_operator").length,
      itTeamDelta: 0,
      socTeam: users.filter((user) => user.role === "soc_analyst").length,
      socTeamDelta: 0,
      privilegedAccounts: users.filter((user) => user.privileged).length,
      privilegedDelta: 0,
      staleAccess: users.filter((user) => user.status === "inactive").length,
      staleAccessDelta: 0,
      pendingInvites: 0,
      inviteDelta: 0,
      mfaCoverage: 0,
      mfaCoverageDelta: 0,
      riskyIdentities: users.filter((user) => ["high", "critical"].includes(user.riskLevel)).length,
      riskyIdentitiesDelta: 0,
      directorySyncHealth: snapshot.agents.length ? Math.round((snapshot.agents.filter((agent) => agent.status === "healthy").length / snapshot.agents.length) * 100) : 0,
      approvalQueue: snapshot.incidents.filter((incident) => incident.status === "new" || incident.status === "investigating").length,
    },
    users,
    invites: [],
    creationOptions: {
      departments: departments.length ? departments : ["Endpoint Operations"],
      managers: [],
      roles: ["Endpoint user"],
      defaults: { employee: { department: departments[0] ?? "Endpoint Operations", role: "Endpoint user" }, team: { department: departments[0] ?? "Endpoint Operations", role: "Endpoint user" } },
    },
    teamCoverage: [],
    roleSummaries: [{ id: "endpoint-user", name: "Endpoint user", members: users.length, description: "Identity observed on a connected managed endpoint.", permissions: ["My Device", "Support"], builtIn: true }],
    filterOptions: { roles: ["Endpoint user"], departments, statuses: ["active", "inactive", "suspended", "invited"] },
  };
}
