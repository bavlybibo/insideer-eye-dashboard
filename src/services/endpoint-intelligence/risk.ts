import "server-only";

import { clamp, metadataString, severityWeight } from "@/services/endpoint-intelligence/presentation";
import type { InsiderIncident, NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { RiskLevel } from "@/types/risk";

const incidentWeight: Record<InsiderIncident["severity"], number> = {
  low: 4,
  medium: 12,
  high: 24,
  critical: 38,
};

export function riskLevel(score: number): RiskLevel {
  if (score >= 75) return "critical";
  if (score >= 50) return "high";
  if (score >= 25) return "medium";
  return "low";
}

export function isAgentSelfNoise(event: NormalizedTelemetryEvent) {
  const process = event.process?.name?.toLowerCase() ?? "";
  const parent = event.process?.parentName?.toLowerCase() ?? "";
  const source = event.source.toLowerCase();
  const helper = ["powershell.exe", "pwsh.exe", "netstat.exe", "cmd.exe"].includes(process);
  return source.includes("insideer-eye-agent-helper") || (helper && parent.includes("insideer-eye-agent"));
}

function isHistoricalLifecycleAlert(event: NormalizedTelemetryEvent) {
  if (event.eventType !== "alert_raised") return false;
  const title = metadataString(event, "alertTitle")?.trim().toLowerCase() ?? "";
  const category = metadataString(event, "alertCategory")?.trim().toLowerCase() ?? "";
  const lifecycleOnly = event.metadata.lifecycleOnly === true;
  return lifecycleOnly
    || ["application started", "application stopped", "process observed", "process ended"].includes(title)
    || category === "process_lifecycle";
}

export function isExplicitDetectionEvent(event: NormalizedTelemetryEvent) {
  if (isHistoricalLifecycleAlert(event)) return false;
  return [
    "alert_raised",
    "agent_tampering",
    "agent_stopped",
    "queue_integrity_warning",
    "policy_violation",
    "bulk_directory_copy",
  ].includes(event.eventType);
}

function riskFingerprint(event: NormalizedTelemetryEvent) {
  const supplied = event.metadata.alertFingerprint;
  if (typeof supplied === "string" && supplied.trim()) return supplied.trim();
  return [event.eventType, event.userId, event.deviceId, event.process?.name, event.destination?.domain ?? event.destination?.ip, event.file?.classification ?? event.file?.extension, event.usb?.deviceIdHash]
    .filter(Boolean)
    .join("|")
    .toLowerCase();
}

function eventFamily(event: NormalizedTelemetryEvent) {
  if (event.eventType.startsWith("process_") || event.eventType === "alert_raised") return "process";
  if (event.eventType.startsWith("file_") || event.eventType === "bulk_directory_copy") return "file";
  if (["network_connection", "network_listener", "dns_request"].includes(event.eventType)) return "network";
  if (event.eventType.startsWith("usb_")) return "usb";
  return "integrity";
}

export function eventRisk(events: NormalizedTelemetryEvent[], incidents: InsiderIncident[]) {
  const now = Date.now();
  const windows = new Map<string, number>();
  const familyScores = new Map<string, number>();
  const familyCaps: Record<string, number> = { process: 15, file: 30, network: 20, usb: 20, integrity: 40 };
  for (const event of events) {
    if (isAgentSelfNoise(event)) continue;
    const age = now - new Date(event.occurredAt).getTime();
    if (age < 0 || age > 7 * 24 * 60 * 60 * 1000) continue;
    if (!isExplicitDetectionEvent(event)) continue;
    const windowKey = `${riskFingerprint(event)}:${Math.floor(new Date(event.occurredAt).getTime() / (30 * 60 * 1000))}`;
    if (windows.has(windowKey)) continue;
    windows.set(windowKey, 1);
    const decay = age <= 24 * 60 * 60 * 1000 ? 1 : age <= 3 * 24 * 60 * 60 * 1000 ? 0.55 : 0.25;
    const contribution = Math.round(severityWeight[event.severity] * decay);
    const family = eventFamily(event);
    familyScores.set(family, Math.min(familyCaps[family] ?? 25, (familyScores.get(family) ?? 0) + contribution));
  }
  const eventScore = [...familyScores.values()].reduce((sum, value) => sum + value, 0);
  const incidentGroups = new Map<string, InsiderIncident>();
  for (const incident of incidents.filter((item) => item.status !== "resolved")) {
    const key = `${incident.title}|${incident.relatedUserId ?? ""}|${incident.relatedDeviceId ?? ""}`.toLowerCase();
    const current = incidentGroups.get(key);
    if (!current || current.updatedAt < incident.updatedAt) incidentGroups.set(key, incident);
  }
  const incidentScore = Math.min(40, [...incidentGroups.values()].reduce((sum, incident) => sum + incidentWeight[incident.severity], 0));
  return clamp(eventScore + incidentScore);
}
