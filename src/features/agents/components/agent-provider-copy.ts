import type { AgentCapabilityId } from "@/types/agent-control-plane";

const linuxCopy: Partial<Record<AgentCapabilityId, { title: string; question: string; description: string }>> = {
  session_presence: { title: "Linux session presence", question: "Which logind sessions were observed?", description: "Bounded logind observations, with unknown lock state and explicit completeness. No RDP inference." },
  data_movement: { title: "Watched-path metadata", question: "Which watched-file differences were observed?", description: "Partial metadata reconciliation. Copy causality, source/destination and removable identity are unavailable." },
  network_attribution: { title: "Agent-derived network observations", question: "Which local sockets were observed?", description: "AGENT_DERIVED procfs metadata. Process attribution may be unavailable. No network-wide sensor, packet capture or DPI." },
  software_inventory: { title: "Linux software inventory", question: "Which packages were observed in the declared dpkg scope?", description: "A bounded package snapshot; empty, partial, unavailable and stale are separate conditions." },
};

export function providerCapabilityCopy(platform: string, capability: AgentCapabilityId) {
  return platform === "linux" ? linuxCopy[capability] : undefined;
}

export function capabilityPrivacyBoundary(capability: AgentCapabilityId) {
  const boundaries: Partial<Record<AgentCapabilityId, string>> = {
    process_activity: "Raw command lines are not required.", registry_activity: "Arbitrary registry values are not collected.",
    data_movement: "File contents are not collected.", network_attribution: "Packet contents are not inspected.",
    usb_port_monitoring: "Raw USB serials and device contents are not collected.",
    foreground_activity: "Screen contents, window text and keystrokes are not collected.",
    clipboard_activity: "Clipboard content is not collected.", removable_transfer_correlation: "File contents and raw device serials are not collected.",
    safe_commands: "Arbitrary shell execution is prohibited.", software_inventory: "Only software package metadata is collected.",
  };
  return boundaries[capability] ?? "Only operational Agent health metadata is collected.";
}
