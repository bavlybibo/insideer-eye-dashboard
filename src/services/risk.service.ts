import "server-only";

import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";
import { isAgentSelfNoise, isExplicitDetectionEvent } from "@/services/endpoint-intelligence.shared";
import type { InsiderIncident, NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { RiskCategory, RiskCenterData, RiskLevel } from "@/types/risk";
import type { EntityScope } from "@/types/tenancy";

const weights = { informational: 0, low: 2, medium: 8, high: 18, critical: 30 } as const;

function clamp(value: number) { return Math.max(0, Math.min(100, Math.round(value))); }
function level(score: number): RiskLevel { return score >= 75 ? "critical" : score >= 50 ? "high" : score >= 25 ? "medium" : "low"; }
function relative(timestamp?: string) {
  if (!timestamp) return "not observed";
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60_000));
  return minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`;
}
function eventCategory(event: NormalizedTelemetryEvent): RiskCategory {
  if (event.eventType.startsWith("file_") || event.eventType.startsWith("usb_") || event.eventType === "bulk_directory_copy") return "data";
  if (event.eventType === "network_connection") return "network";
  if (event.eventType.startsWith("process_") || event.eventType === "agent_tampering") return "device";
  if (event.eventType === "policy_violation") return "policy";
  return event.userId ? "identity" : "device";
}
function categoryScore(events: NormalizedTelemetryEvent[], category: RiskCategory) {
  const now = Date.now();
  const windows = new Set<string>();
  let score = 0;
  for (const event of events) {
    if (eventCategory(event) !== category || isAgentSelfNoise(event) || !isExplicitDetectionEvent(event)) continue;
    const occurred = new Date(event.occurredAt).getTime();
    const age = now - occurred;
    if (age < 0 || age > 7 * 24 * 60 * 60 * 1000) continue;
    const fingerprint = [
      event.eventType, event.userId, event.deviceId, event.process?.name,
      event.destination?.domain ?? event.destination?.ip, event.file?.classification ?? event.file?.extension,
      event.usb?.deviceIdHash, Math.floor(occurred / (30 * 60 * 1000)),
    ].filter(Boolean).join("|").toLowerCase();
    if (windows.has(fingerprint)) continue;
    windows.add(fingerprint);
    const decay = age <= 24 * 60 * 60 * 1000 ? 1 : age <= 3 * 24 * 60 * 60 * 1000 ? 0.55 : 0.25;
    score += Math.round(weights[event.severity] * decay);
  }
  return clamp(score);
}
function incidentCategory(incident: InsiderIncident): RiskCategory {
  if (incident.category === "identity") return "identity";
  if (incident.category === "data_protection") return "data";
  return "device";
}

export async function getRiskCenterData(scope: EntityScope): Promise<RiskCenterData> {
  const snapshot = await getEndpointSnapshot(scope, 3_000);
  const open = snapshot.incidents.filter((incident) => incident.status !== "resolved");
  const categories: RiskCategory[] = ["identity", "device", "data", "network", "policy"];
  const scores = Object.fromEntries(categories.map((category) => {
    const eventScore = categoryScore(snapshot.events, category);
    const incidentScore = open.filter((incident) => incidentCategory(incident) === category).reduce((sum, incident) => sum + (incident.severity === "critical" ? 30 : incident.severity === "high" ? 18 : incident.severity === "medium" ? 8 : 2), 0);
    return [category, clamp(eventScore + incidentScore)];
  })) as Record<RiskCategory, number>;
  const overall = clamp(categories.reduce((sum, category) => sum + scores[category], 0) / categories.length);
  const observedAt = new Date().toISOString();
  const users = new Set(snapshot.events.map((event) => event.userId).filter(Boolean));

  const dimensions = categories.map((category) => ({
    id: category,
    label: category === "data" ? "Data movement" : category.charAt(0).toUpperCase() + category.slice(1),
    score: scores[category],
    previousScore: scores[category],
    trend: "stable" as const,
    affectedEntities: category === "identity" ? users.size : snapshot.agents.length,
    openFindings: open.filter((incident) => incidentCategory(incident) === category).length,
    description: `Provider-observed ${category} pressure from connected Native Agent telemetry and retained incidents.`,
    color: category === "identity" ? "#8b5cf6" : category === "device" ? "#06b6d4" : category === "data" ? "#f59e0b" : category === "network" ? "#3b82f6" : "#22c55e",
    sparkline: [scores[category], scores[category], scores[category], scores[category], scores[category]],
    confidence: snapshot.events.length ? 95 : 40,
    evidenceCoverage: snapshot.agents.length ? Math.round((snapshot.agents.filter((agent) => agent.status === "healthy").length / snapshot.agents.length) * 100) : 0,
    businessImpact: level(scores[category]),
    verificationState: "observed" as const,
  }));

  return {
    summary: {
      score: overall,
      previousScore: overall,
      targetScore: 20,
      monthlyReduction: 0,
      exposedAssets: snapshot.agents.filter((agent) => agent.status !== "healthy").length,
      criticalPaths: open.filter((incident) => incident.severity === "critical").length,
      pendingDecisions: open.length,
      lastCalculatedAt: observedAt,
      modelVersion: "native-agent-observation-v1",
      confidence: snapshot.events.length ? 95 : 40,
      dataCompleteness: snapshot.agents.length ? Math.round((snapshot.agents.filter((agent) => agent.lastHeartbeatAt).length / snapshot.agents.length) * 100) : 0,
      sourceCoverage: snapshot.agents.length ? 100 : 0,
      primaryReason: open[0]?.summary ?? (snapshot.events.length ? "No open deterministic incident currently dominates endpoint risk." : "No provider-observed endpoint telemetry has been retained."),
    },
    dimensions,
    drivers: open.slice(0, 12).map((incident) => ({
      id: incident.id,
      title: incident.title,
      category: incidentCategory(incident),
      contribution: incident.severity === "critical" ? 30 : incident.severity === "high" ? 18 : incident.severity === "medium" ? 8 : 2,
      affectedEntities: Number(Boolean(incident.relatedDeviceId)) + Number(Boolean(incident.relatedUserId)),
      level: incident.severity,
      change: 0,
      summary: incident.summary,
      recommendedAction: "Review linked evidence and prepare a governed response only when the observation is confirmed.",
    })),
    topology: {
      nodes: snapshot.agents.map((agent, index) => ({
        id: agent.deviceId,
        label: agent.hostname,
        subtitle: `${agent.owner} · ${agent.os}`,
        kind: "device" as const,
        x: 15 + (index % 4) * 24,
        y: 25 + Math.floor(index / 4) * 28,
        riskScore: clamp(["identity", "device", "data", "network", "policy"].reduce((sum, category) => sum + categoryScore(snapshot.events.filter((event) => event.deviceId === agent.deviceId), category as RiskCategory), 0)),
        status: agent.status === "healthy" ? "healthy" as const : agent.status === "offline" ? "offline" as const : "attention" as const,
        location: agent.siteName,
        owner: agent.owner,
        findings: open.filter((incident) => incident.relatedDeviceId === agent.deviceId).map((incident) => incident.title),
        metrics: [
          { label: "Heartbeat", value: relative(agent.lastHeartbeatAt) },
          { label: "Policy", value: `${agent.policyId} v${agent.policyVersion}` },
          { label: "Queue", value: String(agent.queuedTelemetryEvents) },
        ],
      })),
      connections: [],
    },
    attackPaths: open.slice(0, 10).map((incident) => ({
      id: `path:${incident.id}`,
      title: incident.title,
      level: incident.severity,
      likelihood: incident.evidenceCompleteness,
      businessImpact: incident.severity,
      source: incident.relatedUserId ?? "Endpoint identity attribution pending",
      target: incident.relatedDeviceId ?? "Managed endpoint",
      summary: incident.summary,
      steps: incident.eventIds.map((eventId, index) => ({
        id: `${incident.id}:${eventId}`,
        order: index + 1,
        nodeId: incident.relatedDeviceId ?? incident.id,
        label: `Observed event ${index + 1}`,
        technique: "Provider-observed endpoint telemetry",
        detail: eventId,
        confidence: incident.evidenceCompleteness,
        verificationState: "observed" as const,
        observedAt: incident.updatedAt,
      })),
      remediation: ["Review retained metadata", "Confirm business context", "Use governed Agent commands when justified"],
    })),
    departments: [...new Set(snapshot.agents.map((agent) => agent.departmentName))].map((department) => {
      const agents = snapshot.agents.filter((agent) => agent.departmentName === department);
      const deviceIds = new Set(agents.map((agent) => agent.deviceId));
      const events = snapshot.events.filter((event) => event.deviceId && deviceIds.has(event.deviceId));
      const score = clamp(["identity", "device", "data", "network", "policy"].reduce((sum, category) => sum + categoryScore(events, category as RiskCategory), 0));
      return { id: department.toLowerCase().replace(/\W+/g, "-"), department, devices: agents.length, users: new Set(events.map((event) => event.userId).filter(Boolean)).size, score, level: level(score), identity: categoryScore(events, "identity"), device: categoryScore(events, "device"), data: categoryScore(events, "data"), network: categoryScore(events, "network"), policy: categoryScore(events, "policy"), trend: 0 };
    }),
    trends: [{ label: "Current", total: overall, identity: scores.identity, device: scores.device, network: scores.network }],
    predictions: [],
  };
}
