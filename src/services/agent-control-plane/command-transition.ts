import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { commandEvent } from "@/services/agent-control-plane/command-event";
import type { AgentCommand, AgentCommandState } from "@/types/agent-control-plane";

const transitions: Record<AgentCommandState, readonly AgentCommandState[]> = {
  draft: ["approval_pending", "approved", "cancelled", "expired"],
  approval_pending: ["approved", "cancelled", "expired"],
  approved: ["queued", "cancelled", "expired"],
  queued: ["delivered", "cancelled", "expired"],
  delivered: ["delivered", "acknowledged", "running", "failed", "expired"],
  acknowledged: ["running", "verifying", "failed"],
  running: ["verifying", "failed"],
  verifying: ["completed", "failed"],
  completed: ["rolled_back"],
  failed: [],
  rolled_back: [],
  cancelled: [],
  expired: [],
};
function assertTransition(previous: AgentCommandState, next: AgentCommandState) {
  if (!transitions[previous].includes(next)) {
    throw new AgentControlPlaneError(
      "INVALID_COMMAND_TRANSITION",
      `Command cannot transition from ${previous} to ${next}.`,
      409,
    );
  }
}
export function prepareTransition(input: {
  command: AgentCommand;
  nextState: AgentCommandState;
  actor: { type: "user" | "agent" | "system"; id: string };
  reason: string;
  patch?: Partial<AgentCommand>;
}) {
  assertTransition(input.command.state, input.nextState);
  const now = new Date().toISOString();
  const next: AgentCommand = {
    ...input.command,
    ...input.patch,
    state: input.nextState,
    version: input.command.version + 1,
    updatedAt: now,
  };
  return {
    commandId: input.command.id,
    agentId: input.command.agentId,
    expectedVersion: input.command.version,
    next,
    event: commandEvent(next, input.command.state, input.actor, input.reason),
  };
}
