import "server-only";
import { assertCommandProvider } from "@/services/agent-control-plane/command-provider";
import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { signAgentCommand } from "@/lib/agents/command-trust";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { commandEvent } from "@/services/agent-control-plane/command-event";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { syncFilePolicyCommandReceipt } from "@/services/file-policy-receipt.service";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import {
  agentCommandResultPassed,
  validateAgentCommandResult,
} from "@/services/agent-control-plane/command-verification";
import type {
  AgentCommand,
  AgentCommandAcknowledgement,
  AgentCommandResult,
  AgentCommandState,
  AgentIdentity,
} from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";
export { createAgentCommand } from "@/services/agent-control-plane/command-create.service";
export { getAgentCommand } from "@/services/agent-control-plane/command-detail.service";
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
async function transition(input: {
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
  return getAgentControlPlaneRepository().transitionCommand({
    commandId: input.command.id,
    agentId: input.command.agentId,
    expectedVersion: input.command.version,
    next,
    event: commandEvent(next, input.command.state, input.actor, input.reason),
  });
}
export async function listCommandsForAgent(identity: AgentIdentity, options: { after?: string; limit?: number }) {
  const repository = getAgentControlPlaneRepository();
  await assertCommandProvider(identity, identity.agentId);
  const config = getAgentControlPlaneConfig();
  const available = await repository.listDeliverableCommands(
    identity.agentId,
    options.after,
    options.limit ?? 10,
    config.commandDeliveryLeaseSeconds,
  );
  const delivered: AgentCommand[] = [];
  for (let command of available) {
    if (new Date(command.expiresAt) <= new Date()) {
      command = await transition({
        command,
        nextState: "expired",
        actor: { type: "system", id: "agent-command-expiry" },
        reason: "Command expired before delivery.",
      });
      await syncFilePolicyCommandReceipt(identity, command);
      continue;
    }
    if (command.state === "approved") {
      command = await transition({
        command,
        nextState: "queued",
        actor: { type: "system", id: "agent-command-queue" },
        reason: "Approved command entered the delivery queue.",
        patch: { queuedAt: new Date().toISOString() },
      });
    }
    if (command.state === "queued") {
      command = await transition({
        command,
        nextState: "delivered",
        actor: { type: "system", id: "agent-command-delivery" },
        reason: "Command delivered to authenticated Agent poll.",
        patch: { deliveredAt: new Date().toISOString() },
      });
    } else if (command.state === "delivered") {
      command = await transition({
        command,
        nextState: "delivered",
        actor: { type: "system", id: "agent-command-redelivery" },
        reason: "Command delivery lease expired; command was offered again.",
        patch: { deliveredAt: new Date().toISOString() },
      });
    }
    delivered.push(command);
  }
  return {
    commands: delivered.map((command) => signAgentCommand(command, identity.deviceId)),
    serverTime: new Date().toISOString(),
    pollIntervalSeconds: config.commandPollIntervalSeconds,
  };
}
export async function acknowledgeAgentCommand(
  identity: AgentIdentity,
  commandId: string,
  input: AgentCommandAcknowledgement,
) {
  await assertCommandProvider(identity, identity.agentId);
  const repository = getAgentControlPlaneRepository();
  const command = await repository.getCommand(identity, commandId);
  if (!command || command.agentId !== identity.agentId)
    throw new AgentControlPlaneError("COMMAND_NOT_FOUND", "Command not found.", 404);
  if (command.version !== input.version) {
    const alreadyApplied =
      input.version < command.version &&
      ((input.state === "received" &&
        ["acknowledged", "running", "verifying", "completed", "failed"].includes(command.state)) ||
        (input.state === "running" && ["running", "verifying", "completed", "failed"].includes(command.state)) ||
        (input.state === "rejected" && command.state === "failed"));
    if (alreadyApplied) return command;
    throw new AgentControlPlaneError("COMMAND_VERSION_CONFLICT", "Command version changed.", 409);
  }
  if (input.state === "rejected") {
    const failed = await transition({
      command,
      nextState: "failed",
      actor: { type: "agent", id: identity.agentId },
      reason: input.reason ?? "Agent rejected the command.",
      patch: { failedAt: input.observedAt, failureReason: input.reason ?? "Rejected by Agent." },
    });
    await syncFilePolicyCommandReceipt(identity, failed);
    return failed;
  }
  if (input.state === "running") {
    const acknowledged =
      command.state === "delivered"
        ? await transition({
            command,
            nextState: "acknowledged",
            actor: { type: "agent", id: identity.agentId },
            reason: "Agent acknowledged command receipt.",
            patch: { acknowledgedAt: input.observedAt },
          })
        : command;
    return transition({
      command: acknowledged,
      nextState: "running",
      actor: { type: "agent", id: identity.agentId },
      reason: "Agent reported command execution started.",
      patch: { startedAt: input.observedAt },
    });
  }
  return transition({
    command,
    nextState: "acknowledged",
    actor: { type: "agent", id: identity.agentId },
    reason: "Agent acknowledged command receipt.",
    patch: { acknowledgedAt: input.observedAt },
  });
}
export async function completeAgentCommand(
  identity: AgentIdentity,
  commandId: string,
  result: AgentCommandResult,
  correlationId: string,
) {
  await assertCommandProvider(identity, identity.agentId);
  const repository = getAgentControlPlaneRepository();
  let command = await repository.getCommand(identity, commandId);
  if (!command || command.agentId !== identity.agentId)
    throw new AgentControlPlaneError("COMMAND_NOT_FOUND", "Command not found.", 404);
  if (command.version !== result.version) {
    const resultAlreadyApplied =
      result.version < command.version &&
      ["completed", "failed"].includes(command.state) &&
      command.verificationHash === result.evidence.integrityHash;
    if (resultAlreadyApplied) return command;
    throw new AgentControlPlaneError("COMMAND_VERSION_CONFLICT", "Command version changed.", 409);
  }
  validateAgentCommandResult(command, result);
  if (command.state === "acknowledged") {
    command = await transition({
      command,
      nextState: "running",
      actor: { type: "agent", id: identity.agentId },
      reason: "Execution start inferred from a valid result envelope.",
      patch: { startedAt: result.startedAt },
    });
  }
  command = await transition({
    command,
    nextState: "verifying",
    actor: { type: "agent", id: identity.agentId },
    reason: "Agent result received; backend verification started.",
    patch: {
      verificationStartedAt: new Date().toISOString(),
      agentResult: { ...result.details, executionReceipt: result.receipt },
    },
  });
  const evidenceValid =
    /^[0-9a-f]{64}$/i.test(result.evidence.integrityHash) && new Date(result.evidence.observedAt) <= new Date();
  const success = evidenceValid && agentCommandResultPassed(command, result);
  command = await transition({
    command,
    nextState: success ? "completed" : "failed",
    actor: { type: "system", id: "agent-result-verifier" },
    reason: success ? "Command result passed backend verification." : "Command result failed backend verification.",
    patch: success
      ? {
          completedAt: result.finishedAt,
          verificationSummary: result.summary,
          verificationHash: result.evidence.integrityHash,
        }
      : {
          failedAt: result.finishedAt,
          failureReason: result.state === "failed" ? result.summary : "Verification evidence was invalid.",
          verificationSummary: result.summary,
          verificationHash: result.evidence.integrityHash,
        },
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: success ? "agent.command.completed" : "agent.command.failed",
    actorId: identity.agentId,
    actorType: "provider",
    targetId: command.id,
    correlationId,
    outcome: success ? "success" : "failure",
    details: {
      commandType: command.commandType,
      state: command.state,
      evidenceHashPresent: Boolean(command.verificationHash),
    },
  });
  await syncFilePolicyCommandReceipt(identity, command);
  return command;
}
export async function approveAgentCommand(input: {
  scope: EntityScope;
  commandId: string;
  actorId: string;
  correlationId: string;
}) {
  const repository = getAgentControlPlaneRepository();
  let command = await repository.getCommand(input.scope, input.commandId);
  if (!command) throw new AgentControlPlaneError("COMMAND_NOT_FOUND", "Command not found.", 404);
  await assertCommandProvider(input.scope, command.agentId);
  const approvedAt = new Date().toISOString();
  command = await transition({
    command,
    nextState: "approved",
    actor: { type: "user", id: input.actorId },
    reason: "Command approved after governed review.",
    patch: {
      approvedAt,
      approvedBy: input.actorId,
      approval: {
        approved: true,
        approvalId: createAgentControlPlaneId("approval"),
        approvedAt,
        approvedBy: input.actorId,
      },
    },
  });
  command = await transition({
    command,
    nextState: "queued",
    actor: { type: "system", id: "agent-command-queue" },
    reason: "Approved command entered the delivery queue.",
    patch: { queuedAt: new Date().toISOString() },
  });
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.command.approved",
    actorId: input.actorId,
    actorType: "user",
    targetId: command.id,
    correlationId: input.correlationId,
    outcome: "success",
    details: { commandType: command.commandType },
  });
  return command;
}
export async function listAgentCommands(scope: EntityScope, agentId?: string, limit = 250) {
  return getAgentControlPlaneRepository().listCommands(scope, agentId, limit);
}
export async function cancelAgentCommand(input: {
  scope: EntityScope;
  commandId: string;
  actorId: string;
  reason: string;
  correlationId: string;
}) {
  const repository = getAgentControlPlaneRepository();
  const command = await repository.getCommand(input.scope, input.commandId);
  if (!command) throw new AgentControlPlaneError("COMMAND_NOT_FOUND", "Command not found.", 404);
  if (["completed", "failed", "rolled_back", "cancelled", "expired"].includes(command.state)) {
    throw new AgentControlPlaneError("INVALID_COMMAND_TRANSITION", "This command can no longer be cancelled.", 409);
  }
  const next = await transition({
    command,
    nextState: "cancelled",
    actor: { type: "user", id: input.actorId },
    reason: input.reason,
    patch: { cancelledAt: new Date().toISOString() },
  });
  await syncFilePolicyCommandReceipt(input.scope, next);
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.command.cancelled",
    actorId: input.actorId,
    actorType: "user",
    targetId: command.id,
    correlationId: input.correlationId,
    outcome: "success",
    details: { commandType: command.commandType },
  });
  return next;
}
