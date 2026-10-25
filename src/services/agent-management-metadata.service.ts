import "server-only";

import {
  compareAndSetAgentManagementMetadata,
  findAgentManagementMetadata,
} from "@/repositories/agent-management-metadata.repository";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import type { AgentManagementMetadataUpdate } from "@/types/agent-management-metadata";
import type { EntityScope } from "@/types/tenancy";

export async function getAgentManagementMetadata(scope: EntityScope, agentId: string) {
  return findAgentManagementMetadata(scope, agentId);
}

export async function updateAgentManagementMetadata(
  scope: EntityScope, agentId: string, actorId: string, correlationId: string,
  input: AgentManagementMetadataUpdate,
) {
  const { before, after } = await compareAndSetAgentManagementMetadata(scope, agentId, actorId, input);
  if (!after) throw new Error("AGENT_METADATA_VERSION_CONFLICT");
  await auditAgentControlPlaneEvent({
    ...scope, type: "agent.management_metadata.updated", actorId, actorType: "user",
    targetId: agentId, correlationId, outcome: "success",
    details: {
      reason: input.updateReason, previousVersion: before?.version ?? 0, newVersion: after.version,
      oldValue: before ?? null, newValue: after, immutableIdentityChanged: false,
    },
  });
  return after;
}
