import "server-only";
import { agentRemoteActionsAllowed } from "@/lib/agents/provider-profile";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import type { EntityScope } from "@/types/tenancy";

export async function assertCommandProvider(scope: EntityScope, agentId: string) {
  const agent = await getAgentControlPlaneRepository().getAgent(scope, agentId);
  if (!agent || !agentRemoteActionsAllowed(agent)) {
    throw new AgentControlPlaneError("ACCESS_DENIED", "Remote actions are disabled for this Agent provider.", 409);
  }
  return agent;
}
