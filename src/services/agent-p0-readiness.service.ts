import "server-only";

import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { calculateAgentStatus } from "@/lib/agents/status";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { getAgentExposureSummary } from "@/services/agent-exposure.service";
import { agentCommandTypes } from "@/types/agent-control-plane/commands";
import type {
  AgentCommand,
  AgentP0Check,
  AgentP0Readiness,
  StoredAgentHeartbeat,
} from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

const SAFE_AUTOMATED_COMMANDS = new Set([
  "collect_snapshot",
  "refresh_policy",
  "flush_event_queue",
  "run_connection_test",
]);

function terminal(command: AgentCommand) {
  return command.state === "completed" || command.state === "failed";
}

function detectionEvent(event: NormalizedTelemetryEvent) {
  return event.eventType === "alert_raised"
    || event.severity === "critical"
    || event.severity === "high"
    || typeof event.metadata?.detectionRuleId === "string";
}

function heartbeatEvidence(heartbeats: StoredAgentHeartbeat[], offlineSeconds: number) {
  const chronological = [...heartbeats].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  let largestGap = 0;
  let reconnectGapObserved = false;
  let backlogDrainObserved = false;
  let maximumQueue = 0;
  for (let index = 0; index < chronological.length; index += 1) {
    const current = chronological[index];
    maximumQueue = Math.max(maximumQueue, current.telemetry.queueDepth);
    if (index === 0) continue;
    const previous = chronological[index - 1];
    const gapSeconds = Math.max(
      0,
      Math.floor((new Date(current.receivedAt).getTime() - new Date(previous.receivedAt).getTime()) / 1000),
    );
    largestGap = Math.max(largestGap, gapSeconds);
    if (gapSeconds > offlineSeconds) reconnectGapObserved = true;
    if (previous.telemetry.queueDepth > current.telemetry.queueDepth) backlogDrainObserved = true;
  }
  return {
    largestGap,
    reconnectGapObserved,
    backlogDrainObserved,
    maximumQueue,
    currentQueue: heartbeats[0]?.telemetry.queueDepth ?? 0,
  };
}

function push(
  checks: AgentP0Check[],
  id: string,
  label: string,
  state: AgentP0Check["state"],
  detail: string,
  observedAt?: string,
) {
  checks.push({ id, label, state, detail, observedAt });
}

export async function getAgentP0Readiness(scope: EntityScope, agentId: string): Promise<AgentP0Readiness | null> {
  const repository = getAgentControlPlaneRepository();
  const agent = await repository.getAgent(scope, agentId);
  if (!agent) return null;

  const [heartbeats, policy, commands, allEvents, exposure] = await Promise.all([
    repository.listHeartbeats(scope, agentId, 120),
    repository.getPolicy(scope, agentId),
    repository.listCommands(scope, agentId, 500),
    getInsiderRiskRepository().listTelemetryEvents(scope, 1200),
    getAgentExposureSummary(scope, agentId),
  ]);

  const events = allEvents.filter((event) => event.deviceId === agent.deviceId);
  const latestHeartbeat = heartbeats[0];
  const currentStatus = calculateAgentStatus(agent);
  const v2Events = events.filter((event) => event.schemaVersion === "2.0");
  const correlated = v2Events.filter((event) => event.causality?.id);
  const detections = v2Events.filter(detectionEvent);
  const terminalCommands = commands.filter(terminal);
  const verifiedCommands = terminalCommands.filter((command) => Boolean(command.verificationHash || command.verificationSummary));
  const liveTerminalTypes = [...new Set(terminalCommands.map((command) => command.commandType))].sort();
  const safeRoundTripObserved = terminalCommands.some((command) => SAFE_AUTOMATED_COMMANDS.has(command.commandType));
  const reconnect = heartbeatEvidence(heartbeats, getAgentControlPlaneConfig().heartbeatOfflineSeconds);
  const checks: AgentP0Check[] = [];
  const supportedAgentGeneration = agent.capabilities.includes("health") && agent.capabilities.includes("safe_commands");

  push(
    checks,
    "agent-connection",
    "Capability-negotiated Agent connection",
    supportedAgentGeneration && currentStatus !== "offline" && Boolean(latestHeartbeat) ? "pass" : "fail",
    latestHeartbeat
      ? `v${agent.version} · ${currentStatus} · heartbeat ${latestHeartbeat.receivedAt}`
      : `v${agent.version} · no authenticated heartbeat`,
    latestHeartbeat?.receivedAt,
  );

  push(
    checks,
    "telemetry-v2",
    "Heartbeat / Telemetry v2",
    v2Events.length > 0 ? "pass" : "pending",
    `${v2Events.length} normalized v2 event(s) observed; ${correlated.length} carry causality.`,
    v2Events[0]?.occurredAt,
  );

  const policySynced = Boolean(
    policy
    && latestHeartbeat
    && latestHeartbeat.policy.state === "acknowledged"
    && latestHeartbeat.policy.id === policy.policyId
    && latestHeartbeat.policy.version === policy.version,
  );
  push(
    checks,
    "policy-sync",
    "Policy sync",
    policySynced ? "pass" : latestHeartbeat?.policy.state === "failed" ? "fail" : "pending",
    policy
      ? `server ${policy.policyId} v${policy.version}; Agent ${latestHeartbeat?.policy.id ?? "—"} v${latestHeartbeat?.policy.version ?? "—"} ${latestHeartbeat?.policy.state ?? "not observed"}`
      : "No policy document is available.",
    latestHeartbeat?.receivedAt,
  );

  push(
    checks,
    "commands",
    "23 governed command round-trip",
    safeRoundTripObserved && verifiedCommands.length > 0 ? "pass" : "pending",
    `23/23 contract types enabled; ${liveTerminalTypes.length} live terminal type(s); ${verifiedCommands.length} verified result(s). High-impact commands are never auto-exercised.`,
    terminalCommands[0]?.updatedAt,
  );

  const responseObserved = terminalCommands.length > 0;
  const detectionPipelineObserved = detections.length > 0 && correlated.length > 0;
  push(
    checks,
    "detection-investigation-response",
    "Detection → Investigation → Response",
    detectionPipelineObserved && responseObserved ? "pass" : "pending",
    `${detections.length} detection candidate(s), ${correlated.length} correlated v2 event(s), ${terminalCommands.length} terminal response command(s).`,
    detections[0]?.occurredAt ?? terminalCommands[0]?.updatedAt,
  );

  push(
    checks,
    "software-inventory",
    "Software Inventory",
    exposure.inventory?.items.length ? "pass" : "pending",
    exposure.inventory
      ? `${exposure.inventory.items.length} software item(s); provider ${exposure.assessment?.provider ?? "not assessed"}.`
      : "No authenticated software inventory snapshot has reached PostgreSQL.",
    exposure.inventory?.observedAt,
  );

  push(
    checks,
    "enterprise-posture",
    "Enterprise posture",
    latestHeartbeat?.enterprise ? "pass" : "pending",
    latestHeartbeat?.enterprise
      ? `health ${latestHeartbeat.enterprise.healthScore}/100 · tamper ${latestHeartbeat.enterprise.tamperState} · update ${latestHeartbeat.enterprise.updateState} · transport ${latestHeartbeat.enterprise.transportState}`
      : "No Agent 0.9 enterprise heartbeat posture has been observed.",
    latestHeartbeat?.receivedAt,
  );

  const backlogState = reconnect.currentQueue === 0
    ? "pass"
    : reconnect.backlogDrainObserved
      ? "warning"
      : "pending";
  push(
    checks,
    "offline-reconnect-backlog",
    "Offline / reconnect / backlog",
    backlogState,
    `queue ${reconnect.currentQueue}; max observed ${reconnect.maximumQueue}; backlog drain ${reconnect.backlogDrainObserved ? "observed" : "not yet observed"}; reconnect gap ${reconnect.reconnectGapObserved ? "observed" : "not yet observed"} (${reconnect.largestGap}s max).`,
    latestHeartbeat?.receivedAt,
  );

  const blocked = checks.some((check) => check.state === "fail");
  const pending = checks.some((check) => check.state === "pending" || check.state === "warning");
  return {
    agentId: agent.id,
    deviceId: agent.deviceId,
    version: agent.version,
    overall: blocked ? "blocked" : pending ? "partial" : "ready",
    generatedAt: new Date().toISOString(),
    checks,
    commandEvidence: {
      contractTypes: agentCommandTypes.length,
      liveTerminalTypes,
      liveVerifiedResults: verifiedCommands.length,
      safeRoundTripObserved,
      highImpactAutoExerciseDisabled: true,
    },
    reconnectEvidence: {
      currentQueueDepth: reconnect.currentQueue,
      maximumObservedQueueDepth: reconnect.maximumQueue,
      backlogDrainObserved: reconnect.backlogDrainObserved,
      reconnectGapObserved: reconnect.reconnectGapObserved,
      largestHeartbeatGapSeconds: reconnect.largestGap,
    },
  };
}
