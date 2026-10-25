import type { AgentCapabilityId, AgentPolicyDocument, AgentSensorSnapshot, ManagedAgentRecord } from "@/types/agent-control-plane";

export const linuxReadOnlyCapabilities = [
  "health", "process_activity", "session_presence", "network_attribution", "data_movement", "software_inventory",
] as const satisfies readonly AgentCapabilityId[];

export function isLinuxReadOnlyTelemetry(event: { eventType: string; source: string; metadata: Record<string, unknown> }) {
  const providers: Record<string, string> = {
    process_start: "linux_procfs_reconciliation", process_stop: "linux_procfs_reconciliation",
    network_connection: "linux_proc_net_fallback", network_listener: "linux_proc_net_fallback",
    file_created: "linux_watched_path_reconciliation", file_modified: "linux_watched_path_reconciliation", file_deleted: "linux_watched_path_reconciliation",
  };
  return event.source === "insideer-eye-endpoint-agent" && event.metadata.providerIdentity === "LINUX_AGENT"
    && providers[event.eventType] !== undefined && event.metadata.provider === providers[event.eventType]
    && (!event.eventType.startsWith("network_") || event.metadata.provenance === "AGENT_DERIVED");
}

export function agentProviderIdentity(os: ManagedAgentRecord["os"]) {
  return os === "linux" ? "LINUX_AGENT" : os === "windows" ? "WINDOWS_AGENT" : "UNSUPPORTED_AGENT_PROVIDER";
}

export function linuxObservationLabel(event: { metadata: Record<string, unknown>; eventType: string }) {
  if (event.metadata.providerIdentity !== "LINUX_AGENT") return undefined;
  const labels: Record<string, string> = {
    process_start: "Process first observed", process_exit: "Process no longer observed",
    file_create: "File first observed", file_modify: "File metadata changed", file_delete: "File no longer observed",
    network_socket_open: "Socket first observed", network_socket_close: "Socket no longer observed",
  };
  return typeof event.metadata.rawEventType === "string" ? labels[event.metadata.rawEventType] : undefined;
}

export function agentRemoteActionsAllowed(agent: { os?: ManagedAgentRecord["os"] }) {
  return agent.os === "windows";
}

export function providerCapabilities(os: ManagedAgentRecord["os"], advertised: readonly AgentCapabilityId[]) {
  return os === "linux"
    ? [...new Set(advertised.filter((id) => (linuxReadOnlyCapabilities as readonly AgentCapabilityId[]).includes(id)))]
    : [...new Set(advertised)];
}

export function providerSensorSnapshots(agent: Pick<ManagedAgentRecord, "os" | "capabilities" | "sensorStates">): AgentSensorSnapshot[] {
  if (agent.os !== "linux") return agent.sensorStates;
  return linuxReadOnlyCapabilities.map((id) => {
    const observed = agent.sensorStates.find((sensor) => sensor.id === id);
    if (observed && agent.capabilities.includes(id)) return observed;
    return {
      id,
      state: agent.capabilities.includes(id) ? "starting" : "not_supported",
      supported: agent.capabilities.includes(id),
      lastError: agent.capabilities.includes(id) ? "Awaiting provider observation" : "NOT_SUPPORTED_BY_PROVIDER",
    };
  });
}

export function policyForAgentProvider(policy: AgentPolicyDocument, os: ManagedAgentRecord["os"]): AgentPolicyDocument {
  if (os !== "linux") return policy;
  return {
    ...policy,
    capabilities: {
      ...policy.capabilities,
      registryActivity: false, usbPortMonitoring: false, foregroundActivity: false,
      clipboardActivity: false, removableTransferCorrelation: false, safeCommands: false,
    },
    privacy: { ...policy.privacy, collectClipboardMetadata: false, collectForegroundApplicationName: false },
    dashboardControls: Object.fromEntries(Object.entries(policy.dashboardControls).map(([key, value]) =>
      [key, key.startsWith("allow") ? false : value])) as AgentPolicyDocument["dashboardControls"],
    deviceControls: {
      ...policy.deviceControls, approvedUsbDeviceHashes: [], observeUnknownUsbStorage: false,
      allowRemovableReadOnly: false, allowPerDeviceUsbControl: false, blockUnknownUsbStorage: false,
    },
    aiGovernance: { ...policy.aiGovernance, enabled: false, discoveryEnabled: false },
    sensitiveDataGuard: { ...policy.sensitiveDataGuard, enabled: false },
    endpointOperations: {
      ...policy.endpointOperations, enabled: false, mode: "observe", autoInstallSecurityUpdates: false,
      autoInstallThirdPartyUpdates: false, autoReboot: false, allowSoftwareInstall: false,
      allowSoftwareUpdate: false, allowSoftwareUninstall: false, selfHealingAutomaticActions: false,
    },
  };
}
