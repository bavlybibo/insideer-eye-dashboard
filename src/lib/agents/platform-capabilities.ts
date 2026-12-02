import type { AgentCapabilityId } from "@/types/agent-control-plane/common";

/** OS comes from the enrolled record, never a caller-supplied identity header. */
export function hasIncompatiblePlatformCapability(os: string | undefined, capabilities: readonly AgentCapabilityId[]) {
  return capabilities.some((capability) =>
    capability.startsWith("linux_") ? os !== "linux" : os === "linux" && capability === "registry_activity",
  );
}
