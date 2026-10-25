import "server-only";

import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { DeviceConnection, DeviceDetail, DeviceFinding, DeviceInventoryData, DeviceInventoryItem, DeviceSoftware, DeviceTimelineEvent } from "@/types/device";
import type { InsiderIncident, NormalizedTelemetryEvent } from "@/types/insider-risk";
import { clamp, eventDetail, eventLocation, eventRisk, eventTitle, minutesSince, relativeTime, riskLevel, safeEmail, severityWeight, type EndpointSnapshot } from "@/services/endpoint-intelligence.shared";

function mapAgentStatus(agent: ManagedAgentRecord): DeviceInventoryItem["status"] {
  if (agent.status === "healthy") return "online";
  if (agent.status === "offline" || agent.status === "unenrolled") return "offline";
  return "degraded";
}

function mapAgentConnection(agent: ManagedAgentRecord): DeviceInventoryItem["agentStatus"] {
  if (agent.status === "offline" || agent.status === "unenrolled") return "disconnected";
  if (agent.status === "attention" || agent.status === "outdated" || agent.status === "enrolling") return "stale";
  return "connected";
}

function deviceEvents(snapshot: EndpointSnapshot, deviceId: string) {
  return snapshot.events.filter((event) => event.deviceId === deviceId);
}

function deviceIncidents(snapshot: EndpointSnapshot, deviceId: string) {
  return snapshot.incidents.filter((incident) => incident.relatedDeviceId === deviceId);
}

function inventoryItem(agent: ManagedAgentRecord, snapshot: EndpointSnapshot): DeviceInventoryItem {
  const events = deviceEvents(snapshot, agent.deviceId);
  const incidents = deviceIncidents(snapshot, agent.deviceId);
  const score = eventRisk(events, incidents);
  const lastSeen = agent.lastHeartbeatAt ?? agent.lastEventAt;
  return {
    id: agent.deviceId,
    hostname: agent.hostname,
    displayName: agent.hostname,
    user: agent.owner,
    userEmail: agent.owner === "Unassigned" ? "Not attributed" : safeEmail(agent.owner),
    department: agent.departmentName,
    os: agent.os === "windows" ? "Windows" : agent.os === "linux" ? "Linux" : "macOS",
    osVersion: "Not reported by Agent",
    type: "desktop",
    status: mapAgentStatus(agent),
    agentStatus: mapAgentConnection(agent),
    riskScore: score,
    riskLevel: riskLevel(score),
    healthScore: agent.healthScore,
    lastSeen: relativeTime(lastSeen),
    lastSeenMinutes: minutesSince(lastSeen),
    ipAddress: "Not reported",
    policy: `${agent.policyId} v${agent.policyVersion}`,
    patchStatus: "unknown",
    encryption: "unknown",
    vulnerabilities: 0,
    criticalVulnerabilities: 0,
    incidents: incidents.filter((incident) => incident.status !== "resolved").length,
    tags: [...agent.capabilities, agent.integrityState],
  };
}

export function buildDeviceInventory(snapshot: EndpointSnapshot): DeviceInventoryData {
  const devices = snapshot.agents.map((agent) => inventoryItem(agent, snapshot));
  return {
    summary: {
      total: devices.length,
      online: devices.filter((device) => device.status === "online").length,
      attention: devices.filter((device) => device.status === "degraded").length,
      isolated: devices.filter((device) => device.status === "isolated").length,
      offline: devices.filter((device) => device.status === "offline").length,
      highRisk: devices.filter((device) => ["high", "critical"].includes(device.riskLevel)).length,
      highRiskThreshold: 50,
      patchCompliance: devices.length ? Math.round((devices.filter((device) => device.patchStatus === "current").length / devices.length) * 100) : 0,
      agentCoverage: devices.length ? 100 : 0,
      encryptionCoverage: 0,
      staleAgents: devices.filter((device) => device.agentStatus !== "connected").length,
      policyConflicts: snapshot.agents.filter((agent) => agent.policyState === "failed").length,
    },
    devices,
    filterOptions: {
      departments: [...new Set(devices.map((device) => device.department))].sort(),
      policies: [...new Set(devices.map((device) => device.policy))].sort(),
    },
  };
}

function softwareFromEvents(events: NormalizedTelemetryEvent[]): DeviceSoftware[] {
  const latest = new Map<string, NormalizedTelemetryEvent>();
  for (const event of events) {
    if (event.eventType !== "process_start" || !event.process?.name) continue;
    if (!latest.has(event.process.name.toLowerCase())) latest.set(event.process.name.toLowerCase(), event);
  }
  return [...latest.values()].slice(0, 100).map((event) => ({
    id: `process:${event.process?.name?.toLowerCase() ?? event.eventId}`,
    name: event.process?.name ?? "Unknown process",
    version: "Not reported",
    publisher: "Not reported",
    installedAt: event.occurredAt,
    risk: event.process?.privileged ? "medium" : "none",
    status: "approved",
  }));
}

function connectionsFromEvents(events: NormalizedTelemetryEvent[]): DeviceConnection[] {
  return events
    .filter((event) => event.eventType === "network_connection")
    .slice(0, 100)
    .map((event) => ({
      id: event.eventId,
      destination: event.destination?.domain ?? event.destination?.ip ?? "Unknown destination",
      domain: event.destination?.domain ?? "",
      protocol: "TCP",
      port: Number(event.metadata.remotePort ?? 0),
      direction: "outbound",
      volume: event.dataVolumeBytes ? `${event.dataVolumeBytes} bytes` : "Metadata only",
      lastSeen: relativeTime(event.occurredAt),
      risk: event.severity === "critical" ? "critical" : event.severity === "high" ? "high" : event.severity === "medium" ? "medium" : "none",
    }));
}

function timelineFromEvents(events: NormalizedTelemetryEvent[], agents: ManagedAgentRecord[]): DeviceTimelineEvent[] {
  return events.slice(0, 100).map((event) => ({
    id: event.eventId,
    title: eventTitle(event),
    description: eventDetail(event),
    timestamp: event.occurredAt,
    category: event.eventType === "alert_raised" || event.severity === "critical" ? "security" : event.eventType.startsWith("file_") || event.eventType.startsWith("usb_") ? "user" : event.eventType === "policy_violation" ? "policy" : "system",
    tone: event.severity === "critical" ? "danger" : ["high", "medium"].includes(event.severity) ? "warning" : "info",
    actor: event.userId ?? eventLocation(event, agents),
  }));
}

function findingsFromIncidents(incidents: InsiderIncident[]): DeviceFinding[] {
  return incidents.map((incident) => ({
    id: incident.id,
    title: incident.title,
    severity: incident.severity,
    category: "incident",
    status: incident.status === "resolved" ? "resolved" : incident.status === "contained" ? "contained" : "open",
    detectedAt: incident.createdAt,
    description: incident.summary,
    recommendation: "Review the linked incident evidence and prepare a governed response when justified.",
  }));
}

export function buildDeviceDetail(snapshot: EndpointSnapshot, deviceId: string): DeviceDetail | null {
  const agent = snapshot.agents.find((item) => item.deviceId === deviceId || item.id === deviceId);
  if (!agent) return null;
  const events = deviceEvents(snapshot, agent.deviceId);
  const incidents = deviceIncidents(snapshot, agent.deviceId);
  const item = inventoryItem(agent, snapshot);
  return {
    ...item,
    enrolledAt: agent.firstConnectedAt,
    agentVersion: agent.version,
    publicIp: "Not reported",
    macAddress: "Not collected",
    location: agent.siteName,
    manager: "Not reported",
    hardware: {
      manufacturer: "Not reported",
      model: "Not reported",
      serialNumber: "Hashed/not collected",
      processor: "Not reported",
      memory: "Agent runtime only",
      storage: "Not reported",
      biosVersion: "Not reported",
    },
    findings: findingsFromIncidents(incidents),
    software: softwareFromEvents(events),
    connections: connectionsFromEvents(events),
    policies: [{
      id: agent.policyId,
      name: agent.policyId,
      category: "Endpoint Agent policy",
      mode: "monitor",
      status: agent.policyState === "acknowledged" ? "enforced" : agent.policyState === "failed" ? "conflict" : "pending",
      appliedAt: agent.updatedAt,
    }],
    timeline: timelineFromEvents(events, snapshot.agents),
    riskAssessment: {
      truthState: "provider_observed",
      calculatedAt: snapshot.observedAt,
      calculationVersion: "endpoint-observation-v1",
      dataCompleteness: events.length ? 92 : 45,
      limitations: [
        "Hardware inventory, operating-system patch state and encryption status are not reported by this Agent build.",
        "Application state is inferred from process start/stop metadata.",
        "No packet, screen, keyboard, clipboard, message or raw file content is collected.",
      ],
      dimensions: [
        { id: "health", label: "Agent health", score: agent.healthScore, valueLabel: `${agent.healthScore}%`, detail: `Heartbeat ${relativeTime(agent.lastHeartbeatAt)} · integrity ${agent.integrityState}`, measurementState: "measured", source: "Agent Control Plane", calculation: "Backend status from heartbeat, sensors, queue and integrity." },
        { id: "events", label: "Endpoint signals", score: clamp(events.reduce((sum, event) => sum + severityWeight[event.severity], 0)), valueLabel: `${events.length} retained`, detail: "Privacy-safe process, data movement, USB and network metadata.", measurementState: "measured", source: "Native Agent telemetry" },
        { id: "policy", label: "Policy delivery", score: agent.policyState === "acknowledged" ? 0 : 45, valueLabel: agent.policyState, detail: `${agent.policyId} v${agent.policyVersion}`, measurementState: "measured", source: "Agent heartbeat" },
      ],
    },
  };
}
