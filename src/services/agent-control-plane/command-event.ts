import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { AgentCommand, AgentCommandState, AgentCommandTimelineEvent } from "@/types/agent-control-plane";

export function commandEvent(
  command: AgentCommand,
  previousState: AgentCommandState | undefined,
  actor: { type: "user" | "agent" | "system"; id: string },
  reason: string,
): AgentCommandTimelineEvent {
  return {
    tenantId: command.tenantId,
    organizationId: command.organizationId,
    environmentId: command.environmentId,
    id: createAgentControlPlaneId("agent_command_event"),
    commandId: command.id,
    agentId: command.agentId,
    previousState,
    newState: command.state,
    actorType: actor.type,
    actorId: actor.id,
    reason,
    observedAt: command.updatedAt,
  };
}
