import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

export function endpointNetworkSourceIndex(agents: ManagedAgentRecord[]) {
  const index = new Map<string, ManagedAgentRecord[]>();
  for (const agent of agents) {
    const key = JSON.stringify([agent.tenantId, agent.organizationId, agent.environmentId, agent.deviceId]);
    index.set(key, [...(index.get(key) ?? []), agent]);
  }
  return index;
}
export function endpointNetworkProvenance(event: NormalizedTelemetryEvent, agents: ReturnType<typeof endpointNetworkSourceIndex>) {
  const matches = agents.get(JSON.stringify([event.tenantId, event.organizationId, event.environmentId, event.deviceId]));
  return {
    sourceClass: "AGENT_DERIVED" as const,
    providerId: event.source,
    sourceAgentId: matches?.length === 1 ? matches[0].id : undefined,
    scope: { tenantId: event.tenantId, organizationId: event.organizationId, environmentId: event.environmentId },
    receivedAt: event.ingestedAt,
    truthState: event.truthState,
  };
}
