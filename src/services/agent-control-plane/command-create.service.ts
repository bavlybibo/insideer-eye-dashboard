import "server-only";
import { agentRemoteActionsAllowed } from "@/lib/agents/provider-profile";

import { exactProcessResponseCompatibility, missingCapabilitiesForAgentCommand } from "@/lib/agents/capabilities";
import {
  exactProcessInstanceTargetFromObservation,
  isExactProcessInstanceTarget,
} from "@/lib/agents/exact-process-instance";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { commandEvent } from "@/services/agent-control-plane/command-event";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import { buildEndpointActivity } from "@/services/endpoint-intelligence/activity";
import type { AgentCommand, AgentCommandCreateInput, AgentCommandState } from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export async function createAgentCommand(input: {
  scope: EntityScope;
  agentId: string;
  actor: Pick<SessionUser, "id" | "role">;
  command: AgentCommandCreateInput;
  correlationId: string;
}) {
  const repository = getAgentControlPlaneRepository();
  const agent = await repository.getAgent(input.scope, input.agentId);
  if (!agent) throw new AgentControlPlaneError("AGENT_NOT_FOUND", "Agent not found.", 404);
  if (!agentRemoteActionsAllowed(agent)) {
    throw new AgentControlPlaneError("ACCESS_DENIED", "Remote actions are disabled for this read-only Agent provider.", 409);
  }
  const missingCapabilities = missingCapabilitiesForAgentCommand(agent, input.command.commandType);
  if (missingCapabilities.length) {
    throw new AgentControlPlaneError(
      "ACCESS_DENIED",
      `This Agent does not advertise the capabilities required for ${input.command.commandType}.`,
      409,
      { commandType: input.command.commandType, missingCapabilities },
    );
  }
  if (input.command.commandType === "terminate_process") {
    const compatibility = exactProcessResponseCompatibility(agent);
    if (!compatibility.compatible) {
      throw new AgentControlPlaneError(
        "ACCESS_DENIED",
        compatibility.reason ?? "This Agent is incompatible with exact-instance response.",
        409,
        { missingCapabilities: compatibility.missingCapabilities },
      );
    }
    const target = input.command.parameters;
    if (!isExactProcessInstanceTarget(target)) {
      throw new AgentControlPlaneError(
        "VALIDATION_FAILED",
        "Terminate Process requires an exact Agent-observed process identity.",
        422,
      );
    }
    const events = await getInsiderRiskRepository().listTelemetryEvents(input.scope, 5_000);
    const observedProcesses = buildEndpointActivity(
      events.filter((event) => event.deviceId === agent.deviceId && event.truthState === "provider_observed"),
    ).currentProcesses;
    const observedTarget = exactProcessInstanceTargetFromObservation(observedProcesses, target.pid);
    if (!observedTarget || observedTarget.startedAtEpochSeconds !== target.startedAtEpochSeconds) {
      throw new AgentControlPlaneError(
        "VALIDATION_FAILED",
        "Exact process identity unavailable in current Agent-observed telemetry.",
        409,
        { pid: target.pid },
      );
    }
  }
  const policy = await repository.getPolicy(input.scope, agent.id);
  if (!policy) throw new AgentControlPlaneError("POLICY_NOT_FOUND", "Agent policy was not found.", 409);
  const policyFlags: Record<AgentCommandCreateInput["commandType"], boolean> = {
    collect_snapshot: policy.dashboardControls.allowCollectSnapshot,
    refresh_policy: policy.dashboardControls.allowRefreshPolicy,
    flush_event_queue: policy.dashboardControls.allowFlushEventQueue,
    restart_agent: policy.dashboardControls.allowRestartAgent,
    run_connection_test: policy.dashboardControls.allowRunConnectionTest,
    terminate_process: policy.dashboardControls.allowTerminateProcess,
    lock_workstation: policy.dashboardControls.allowLockWorkstation,
    restrict_usb_storage: policy.dashboardControls.allowRestrictUsbStorage,
    restore_usb_storage: policy.dashboardControls.allowRestoreUsbStorage,
    isolate_network: policy.dashboardControls.allowIsolateNetwork,
    release_network: policy.dashboardControls.allowReleaseNetwork,
    terminate_process_tree: policy.dashboardControls.allowTerminateProcessTree,
    quarantine_file: policy.dashboardControls.allowQuarantineFile,
    restore_quarantined_file: policy.dashboardControls.allowRestoreQuarantinedFile,
    block_file_hash: policy.dashboardControls.allowBlockFileHash,
    unblock_file_hash: policy.dashboardControls.allowUnblockFileHash,
    isolate_program_network: policy.dashboardControls.allowIsolateProgramNetwork,
    release_program_network: policy.dashboardControls.allowReleaseProgramNetwork,
    collect_forensic_package: policy.dashboardControls.allowCollectForensicPackage,
    set_removable_read_only: policy.dashboardControls.allowSetRemovableReadOnly,
    restore_removable_write_access: policy.dashboardControls.allowRestoreRemovableWriteAccess,
    disable_usb_device: policy.dashboardControls.allowDisableUsbDevice,
    enable_usb_device: policy.dashboardControls.allowEnableUsbDevice,
  };
  if (!policyFlags[input.command.commandType]) {
    throw new AgentControlPlaneError(
      "ACCESS_DENIED",
      `${input.command.commandType} is disabled by the acknowledged Agent policy.`,
      409,
    );
  }
  const elevatedCommands = new Set<AgentCommandCreateInput["commandType"]>([
    "restart_agent",
    "terminate_process",
    "lock_workstation",
    "restrict_usb_storage",
    "restore_usb_storage",
    "isolate_network",
    "release_network",
    "terminate_process_tree",
    "quarantine_file",
    "restore_quarantined_file",
    "block_file_hash",
    "unblock_file_hash",
    "isolate_program_network",
    "release_program_network",
    "set_removable_read_only",
    "restore_removable_write_access",
    "disable_usb_device",
    "enable_usb_device",
  ]);
  if (elevatedCommands.has(input.command.commandType) && !["super_admin", "it_admin"].includes(input.actor.role)) {
    throw new AgentControlPlaneError("ACCESS_DENIED", "This endpoint action requires an administrator role.", 403);
  }
  const containmentCommands = new Set<AgentCommandCreateInput["commandType"]>([
    "terminate_process",
    "lock_workstation",
    "restrict_usb_storage",
    "isolate_network",
    "terminate_process_tree",
    "quarantine_file",
    "block_file_hash",
    "isolate_program_network",
    "set_removable_read_only",
    "disable_usb_device",
  ]);
  const now = new Date();
  const requiresApproval =
    input.command.commandType === "restart_agent" ||
    (policy.dashboardControls.humanApprovalRequiredForContainment &&
      containmentCommands.has(input.command.commandType));
  const state: AgentCommandState = requiresApproval ? "approval_pending" : "queued";
  const command: AgentCommand = {
    ...input.scope,
    id: createAgentControlPlaneId("agent_command"),
    agentId: agent.id,
    commandType: input.command.commandType,
    state,
    reason: input.command.reason,
    parameters: input.command.parameters ?? {},
    requestedBy: input.actor.id,
    approvedBy: requiresApproval ? undefined : input.actor.id,
    idempotencyKey: input.command.idempotencyKey,
    createdAt: now.toISOString(),
    approvedAt: requiresApproval ? undefined : now.toISOString(),
    approval: requiresApproval
      ? undefined
      : {
          approved: true,
          approvalId: createAgentControlPlaneId("approval"),
          approvedAt: now.toISOString(),
          approvedBy: input.actor.id,
        },
    queuedAt: requiresApproval ? undefined : now.toISOString(),
    expiresAt: new Date(
      now.getTime() +
        Math.min((input.command.expiresInMinutes ?? 30) * 60, policy.dashboardControls.maximumCommandTtlSeconds) *
          1_000,
    ).toISOString(),
    auditReference: createAgentControlPlaneId("AUD_AGENT_COMMAND"),
    version: 1,
    updatedAt: now.toISOString(),
  };
  const created = await repository.createCommand(
    command,
    commandEvent(
      command,
      undefined,
      { type: "user", id: input.actor.id },
      requiresApproval ? "Command requested and awaiting approval." : "Safe command approved and queued.",
    ),
  );
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.command.created",
    actorId: input.actor.id,
    actorType: "user",
    targetId: command.id,
    correlationId: input.correlationId,
    outcome: requiresApproval ? "pending" : "success",
    details: { agentId: agent.id, commandType: command.commandType, state: command.state },
  });
  return created.command;
}
