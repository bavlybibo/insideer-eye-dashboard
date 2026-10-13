import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { exactProcessInstanceResultMatchesTarget } from "@/lib/agents/exact-process-instance";
import type { AgentCommand, AgentCommandResult } from "@/types/agent-control-plane";

function completedDetailsMatch(command: AgentCommand, details: AgentCommandResult["details"]) {
  switch (command.commandType) {
    case "run_connection_test":
      return typeof details.backendReachable === "boolean" && typeof details.policyReachable === "boolean"
        && (typeof details.telemetryReachable === "boolean" || typeof details.telemetryContractReady === "boolean");
    case "refresh_policy":
      return typeof details.policyReachable === "boolean" || typeof details.policyVersion === "string" || typeof details.refreshed === "boolean";
    case "collect_snapshot":
      return (typeof details.queueDepth === "number" && typeof details.sensorCount === "number") || typeof details.snapshotId === "string";
    case "flush_event_queue":
      return typeof details.eventsFlushed === "number" || typeof details.flushedEvents === "number";
    case "restart_agent":
      return typeof details.restartScheduled === "boolean" || typeof details.restartAccepted === "boolean" || typeof details.restartCount === "number";
    case "terminate_process":
      return exactProcessInstanceResultMatchesTarget(command.parameters, details);
    case "lock_workstation":
      return typeof details.workstationLocked === "boolean";
    case "restrict_usb_storage":
    case "restore_usb_storage":
      return typeof details.usbStorageRestricted === "boolean";
    case "isolate_network":
    case "release_network":
      return typeof details.networkIsolated === "boolean";
    case "terminate_process_tree":
      return typeof details.rootPid === "number" && typeof details.requestedProcesses === "number" && typeof details.terminatedProcesses === "number";
    case "quarantine_file":
      return typeof details.quarantineId === "string" && typeof details.sha256 === "string" && typeof details.originalPathHash === "string" && typeof details.sizeBytes === "number";
    case "restore_quarantined_file":
      return typeof details.quarantineId === "string" && typeof details.sha256 === "string" && typeof details.originalPathHash === "string";
    case "block_file_hash":
      return typeof details.sha256 === "string" && typeof details.indicatorAdded === "boolean";
    case "unblock_file_hash":
      return typeof details.sha256 === "string" && typeof details.indicatorRemoved === "boolean";
    case "isolate_program_network":
      return typeof details.isolationId === "string" && typeof details.scope === "string" && typeof details.autoReleaseSeconds === "number";
    case "release_program_network":
      return typeof details.isolationId === "string" && typeof details.released === "boolean";
    case "collect_forensic_package":
      return typeof details.artifactId === "string" && typeof details.sha256 === "string" && typeof details.sizeBytes === "number" && typeof details.localPathHash === "string";
    case "set_removable_read_only":
    case "restore_removable_write_access":
      return typeof details.removableReadOnly === "boolean";
    case "disable_usb_device":
    case "enable_usb_device":
      return typeof details.deviceHash === "string" && typeof details.enabled === "boolean";
  }
}

export function validateAgentCommandResult(command: AgentCommand, result: AgentCommandResult) {
  const details = result.details;
  if (result.receipt.commandId !== command.id || result.receipt.commandType !== command.commandType) {
    throw new AgentControlPlaneError("VALIDATION_FAILED", "Command result receipt does not match the requested command.", 422);
  }
  if (result.state === "failed") {
    const failureEnvelopeValid = typeof details.errorCategory === "string"
      && details.errorCategory.length > 0
      && (details.commandType === undefined || details.commandType === command.commandType);
    if (!failureEnvelopeValid) {
      throw new AgentControlPlaneError("VALIDATION_FAILED", "Failed command results must include a bounded error category.", 422);
    }
  } else if (!completedDetailsMatch(command, details)) {
    throw new AgentControlPlaneError("VALIDATION_FAILED", `Result details do not match ${command.commandType}.`, 422);
  }
  if (result.state === "completed" && command.commandType === "terminate_process" && result.receipt.targetVerified !== true) {
    throw new AgentControlPlaneError("VALIDATION_FAILED", "Terminate Process receipt did not verify the exact target identity.", 422);
  }
  const startedAt = new Date(result.startedAt);
  const finishedAt = new Date(result.finishedAt);
  const evidenceAt = new Date(result.evidence.observedAt);
  if (finishedAt < startedAt || evidenceAt < startedAt || evidenceAt > new Date()) {
    throw new AgentControlPlaneError("VALIDATION_FAILED", "Command result timestamps are inconsistent.", 422);
  }
  if (!/^[0-9a-f]{64}$/i.test(result.evidence.integrityHash)) {
    throw new AgentControlPlaneError("VALIDATION_FAILED", "Command verification evidence must contain a SHA-256 reference.", 422);
  }
}

export function agentCommandResultPassed(command: AgentCommand, result: AgentCommandResult) {
  if (result.state !== "completed" || !completedDetailsMatch(command, result.details)) return false;
  const details = result.details;
  if (command.commandType === "run_connection_test") {
    const telemetryReady = details.telemetryReachable === true || details.telemetryContractReady === true;
    return details.backendReachable === true && details.policyReachable === true && telemetryReady;
  }
  if (command.commandType === "lock_workstation") return details.workstationLocked === true;
  if (command.commandType === "restrict_usb_storage") return details.usbStorageRestricted === true;
  if (command.commandType === "restore_usb_storage") return details.usbStorageRestricted === false;
  if (command.commandType === "isolate_network") return details.networkIsolated === true;
  if (command.commandType === "release_network") return details.networkIsolated === false;
  if (command.commandType === "set_removable_read_only") return details.removableReadOnly === true;
  if (command.commandType === "restore_removable_write_access") return details.removableReadOnly === false;
  if (command.commandType === "disable_usb_device") return details.enabled === false;
  if (command.commandType === "enable_usb_device") return details.enabled === true;
  return true;
}
