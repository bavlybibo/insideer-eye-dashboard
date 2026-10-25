import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { deriveRestartReconnectProof } from "@/services/agent-control-plane/command-restart-verification";
import type { EntityScope } from "@/types/tenancy";

export async function getAgentCommand(scope: EntityScope, commandId: string) {
  const repository = getAgentControlPlaneRepository();
  const command = await repository.getCommand(scope, commandId);
  if (!command) return null;
  const [timeline, heartbeats] = await Promise.all([
    repository.listCommandEvents(scope, commandId, command.agentId),
    command.commandType === "restart_agent"
      ? repository.listHeartbeats(scope, command.agentId, 100)
      : Promise.resolve([]),
  ]);
  return {
    command,
    timeline,
    restartProof: deriveRestartReconnectProof(command, heartbeats),
  };
}
