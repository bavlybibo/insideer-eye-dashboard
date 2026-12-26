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
];

// Advertised capabilities are not proof of active or complete collection.
export function summarizeReportedSensors(agent: {
  capabilities?: string[];
  sensorStates?: { id: string; supported: boolean; state: string }[];
}) {
  const sensors = agentFleetCapabilityIds.map((id) => agent.sensorStates?.find((sensor) => sensor.id === id));
  const supported = sensors.filter((sensor) => sensor?.supported === true && sensor.state !== "not_supported");
  return {
    active: supported.filter((sensor) => (sensor?.state === "active" || sensor?.state === "healthy")).length,
    supported: supported.length,
    unsupported: sensors.filter((sensor) => sensor?.supported === false || sensor?.state === "not_supported").length,
    unknown: sensors.filter((sensor) => !sensor).length,
    needsAttention: supported.some((sensor) => sensor?.state === "error" || sensor?.state === "degraded"),
    commandsAdvertised: agent.capabilities?.includes("safe_commands") === true,
  };
}
