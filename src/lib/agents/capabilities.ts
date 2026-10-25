import type { AgentCapabilityId, AgentCommandCreateInput, ManagedAgentRecord } from "@/types/agent-control-plane";
import { agentRemoteActionsAllowed } from "@/lib/agents/provider-profile";
import {
  exactProcessInstanceCompatibility,
  exactProcessInstanceResponseCapabilities,
} from "@/lib/agents/exact-process-instance";

export const agentOperationalCapabilities = [
  "remote.view",
  "remote.control",
  "jit.elevation",
  "process.kill",
  "network.isolate",
] as const;

export type AgentOperationalCapability = (typeof agentOperationalCapabilities)[number];

const requirements: Record<AgentOperationalCapability, readonly AgentCapabilityId[]> = {
  "remote.view": ["secure_support_channel", "attended_remote_view"],
  "remote.control": ["secure_support_channel", "attended_remote_view", "attended_remote_control"],
  "jit.elevation": ["secure_support_channel", "attended_remote_control", "jit_elevation"],
  "process.kill": ["safe_commands", "typed_containment_commands"],
  "network.isolate": ["safe_commands", "typed_containment_commands"],
};

const commandRequirements: Record<AgentCommandCreateInput["commandType"], readonly AgentCapabilityId[]> = {
  collect_snapshot: ["safe_commands"],
  refresh_policy: ["safe_commands"],
  flush_event_queue: ["safe_commands"],
  restart_agent: ["safe_commands"],
  run_connection_test: ["safe_commands"],
  terminate_process: exactProcessInstanceResponseCapabilities,
  lock_workstation: ["safe_commands", "typed_containment_commands", "response_center"],
  restrict_usb_storage: ["safe_commands", "typed_containment_commands", "removable_device_control"],
  restore_usb_storage: ["safe_commands", "typed_containment_commands", "removable_device_control"],
  isolate_network: ["safe_commands", "typed_containment_commands", "response_center"],
  release_network: ["safe_commands", "typed_containment_commands", "response_center"],
  terminate_process_tree: ["safe_commands", "typed_containment_commands", "process_tree_response"],
  quarantine_file: ["safe_commands", "typed_containment_commands", "file_quarantine"],
  restore_quarantined_file: ["safe_commands", "typed_containment_commands", "file_quarantine"],
  block_file_hash: ["safe_commands", "typed_containment_commands", "hash_indicator_response"],
  unblock_file_hash: ["safe_commands", "typed_containment_commands", "hash_indicator_response"],
  isolate_program_network: ["safe_commands", "typed_containment_commands", "selective_program_isolation"],
  release_program_network: ["safe_commands", "typed_containment_commands", "selective_program_isolation"],
  collect_forensic_package: ["safe_commands", "forensic_collection"],
  set_removable_read_only: ["safe_commands", "typed_containment_commands", "removable_device_control"],
  restore_removable_write_access: ["safe_commands", "typed_containment_commands", "removable_device_control"],
  disable_usb_device: ["safe_commands", "typed_containment_commands", "removable_device_control"],
  enable_usb_device: ["safe_commands", "typed_containment_commands", "removable_device_control"],
};

export function hasAgentOperationalCapability(agent: Pick<ManagedAgentRecord, "capabilities"> & Partial<Pick<ManagedAgentRecord, "os">>, capability: AgentOperationalCapability) {
  return (agent.os === undefined || agentRemoteActionsAllowed(agent)) && requirements[capability].every((required) => agent.capabilities.includes(required));
}

export function resolveAgentOperationalCapabilities(agent: Pick<ManagedAgentRecord, "capabilities"> & Partial<Pick<ManagedAgentRecord, "os">>) {
  return Object.fromEntries(agentOperationalCapabilities.map((capability) => [capability, hasAgentOperationalCapability(agent, capability)])) as Record<AgentOperationalCapability, boolean>;
}

export function requiredCapabilitiesForAgentCommand(commandType: AgentCommandCreateInput["commandType"]) {
  return commandRequirements[commandType];
}

export function missingCapabilitiesForAgentCommand(agent: Pick<ManagedAgentRecord, "capabilities"> & Partial<Pick<ManagedAgentRecord, "os">>, commandType: AgentCommandCreateInput["commandType"]) {
  return commandRequirements[commandType].filter((required) => (agent.os !== undefined && !agentRemoteActionsAllowed(agent)) || !agent.capabilities.includes(required));
}

export function exactProcessResponseCompatibility(agent: Pick<ManagedAgentRecord, "capabilities">) {
  return exactProcessInstanceCompatibility(agent.capabilities);
}
