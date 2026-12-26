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

export function heartbeatAge(agent: Pick<ManagedAgentRecord, "lastHeartbeatAt" | "enabled">, now: Date) {
  if (!agent.enabled || !agent.lastHeartbeatAt) return undefined;
  const elapsed = now.getTime() - Date.parse(agent.lastHeartbeatAt);
  return Number.isFinite(elapsed) && elapsed >= 0 ? Math.floor(elapsed / 1000) : undefined;
}

export function calculateAgentStatus(agent: ManagedAgentRecord, now = new Date()) {
  const config = getAgentControlPlaneConfig();
  if (!agent.lastHeartbeatAt) return "enrolling" as const;
  const ageSeconds = heartbeatAge(agent, now);
  if (ageSeconds === undefined || ageSeconds > config.heartbeatOfflineSeconds) return "offline" as const;
  if (compareVersions(agent.version, agent.latestVersion) < 0) return "outdated" as const;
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
