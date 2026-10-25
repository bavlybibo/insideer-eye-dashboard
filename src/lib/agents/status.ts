import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import type { AgentHeartbeatInput, ManagedAgentRecord } from "@/types/agent-control-plane";

function compareVersions(left: string, right: string) {
  const parse = (value: string) => value.split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const delta = (a[index] ?? 0) - (b[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

export function calculateAgentStatus(agent: ManagedAgentRecord, now = new Date()) {
  const config = getAgentControlPlaneConfig();
  if (!agent.lastHeartbeatAt) return "enrolling" as const;
  const ageSeconds = Math.max(0, Math.floor((now.getTime() - new Date(agent.lastHeartbeatAt).getTime()) / 1000));
  if (ageSeconds > config.heartbeatOfflineSeconds) return "offline" as const;
  if (compareVersions(agent.version, agent.latestVersion) < 0) return "outdated" as const;
  if (agent.os === "linux" && (!agent.capabilities.length || agent.capabilities.some((id) => {
    const sensor = agent.sensorStates.find((item) => item.id === id);
    const observed = sensor?.lastObservedAt ? Date.parse(sensor.lastObservedAt) : Number.NaN;
    const maximumAge = id === "software_inventory" ? 7200 : Math.max(90, config.heartbeatHealthySeconds * 3);
    return !sensor || sensor.state !== "active" || sensor.quality?.coverage !== "full"
      || !Number.isFinite(observed) || observed > now.getTime() + 300000 || now.getTime() - observed > maximumAge * 1000;
  }))) return "attention" as const;
  if (
    ageSeconds > config.heartbeatHealthySeconds ||
    agent.integrityState === "warning" ||
    agent.integrityState === "failed" ||
    agent.policyState !== "acknowledged" ||
    agent.sensorStates.some((sensor) => sensor.state === "degraded" || sensor.state === "error")
  ) return "attention" as const;
  return "healthy" as const;
}

export function calculateHealthScore(heartbeat: AgentHeartbeatInput, heartbeatAgeSeconds = 0) {
  let score = 100;
  score -= Math.min(35, Math.floor(heartbeatAgeSeconds / 5));
  if (heartbeat.integrity.state === "warning") score -= 15;
  if (heartbeat.integrity.state === "failed") score -= 45;
  if (heartbeat.policy.state === "pending") score -= 8;
  if (heartbeat.policy.state === "failed") score -= 20;
  for (const sensor of heartbeat.sensors) {
    if (sensor.state === "degraded") score -= 5;
    if (sensor.state === "error") score -= 15;
    if (sensor.state === "disabled") score -= 4;
  }
  if (Math.abs(heartbeat.clock.skewSeconds) > 300) score -= 8;
  if (heartbeat.telemetry.queueDepth > 1000) score -= 10;
  if (heartbeat.lastError) score -= 8;
  return Math.max(0, Math.min(100, score));
}
