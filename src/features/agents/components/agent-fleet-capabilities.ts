import type { AgentCapabilityId } from "@/types/agent-control-plane";

export const agentFleetCapabilityIds: AgentCapabilityId[] = [
  "health",
  "process_activity",
  "registry_activity",
  "data_movement",
  "network_attribution",
  "usb_port_monitoring",
  "foreground_activity",
  "clipboard_activity",
  "removable_transfer_correlation",
  "safe_commands",
  "session_presence",
  "software_inventory",
];
