import type { ManagedAgentRecord, AgentCommand } from "@/types/agent-control-plane";
import type { InsiderIncident, NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { RemoteSupportSession, SupportMessage, SupportTicket } from "@/types/support";
import type { DirectoryUser } from "@/types/user-management";

export type User360 = {
  user: DirectoryUser;
  agents: ManagedAgentRecord[];
  events: NormalizedTelemetryEvent[];
  incidents: InsiderIncident[];
  commands: AgentCommand[];
  support: {
    tickets: SupportTicket[];
    messages: SupportMessage[];
    sessions: RemoteSupportSession[];
  };
  endpointTruth: {
    registryPersistenceEvents: number;
    priorityCounts: Record<"P0" | "P1" | "P2" | "P3", number>;
    agentSessionIds: string[];
    highestTransportSequence?: number;
    sensorFidelity: Array<{ agentId: string; sensorId: string; state: string; fidelity?: string }>;
    commandTrustConfigured: boolean;
    commandTrustKeyId?: string;
  };
};
