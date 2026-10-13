import type {
  AgentCommand,
  AgentRestartReconnectProof,
  StoredAgentHeartbeat,
} from "@/types/agent-control-plane";

export function deriveRestartReconnectProof(
  command: AgentCommand,
  heartbeats: StoredAgentHeartbeat[],
): AgentRestartReconnectProof | undefined {
  if (command.commandType !== "restart_agent") return undefined;
  if (command.state !== "completed" || !command.completedAt) {
    return {
      state: "pending",
      statement: "The restart command has not reached a backend-verified terminal result.",
    };
  }

  const baseline = heartbeats
    .filter((heartbeat) => new Date(heartbeat.receivedAt) <= new Date(command.createdAt))
    .sort((left, right) => right.receivedAt.localeCompare(left.receivedAt))[0];
  const returned = heartbeats
    .filter((heartbeat) => new Date(heartbeat.receivedAt) > new Date(command.completedAt as string))
    .sort((left, right) => left.receivedAt.localeCompare(right.receivedAt))
    .find((heartbeat) => baseline && heartbeat.agent.restartCount > baseline.agent.restartCount);

  if (!baseline) {
    return {
      state: "unavailable",
      statement: "No pre-command heartbeat baseline exists, so a restart-counter increase cannot be verified.",
    };
  }
  if (!returned) {
    return {
      state: "pending",
      baselineRestartCount: baseline.agent.restartCount,
      statement:
        "The Agent scheduled the restart, but no later heartbeat with an increased durable restart counter has been observed.",
    };
  }
  return {
    state: "verified",
    baselineRestartCount: baseline.agent.restartCount,
    observedRestartCount: returned.agent.restartCount,
    heartbeatId: returned.id,
    observedAt: returned.receivedAt,
    statement: "A later authenticated heartbeat reported a higher durable restart counter.",
  };
}
