import "server-only";
import { policyForAgentProvider } from "@/lib/agents/provider-profile";

import { issuePolicyAuthority } from "@/lib/agents/policy-authority";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import type { AgentIdentity } from "@/types/agent-control-plane";

export async function getAgentPolicy(identity: AgentIdentity) {
  const repository = getAgentControlPlaneRepository();
  const policy = await repository.getPolicy(identity, identity.agentId);
  if (!policy) throw new AgentControlPlaneError("POLICY_NOT_FOUND", "Agent policy was not found.", 404);
  const agent = await repository.getAgent(identity, identity.agentId);
  if (!agent) throw new AgentControlPlaneError("AGENT_NOT_FOUND", "Agent was not found.", 404);
  const issued = issuePolicyAuthority(policyForAgentProvider(policy, agent.os), identity);
  await repository.insertAuthorityReceipt({
    ...identity,
    id: issued.receipt.receiptId,
    receiptType: "policy",
    protocol: issued.receipt.protocol,
    subjectId: policy.policyId,
    authorityVersion: issued.receipt.authorityVersion,
    authorityBundleSha256: issued.receipt.authorityBundleSha256,
    payloadSha256: issued.policySha256,
    audienceDeviceId: identity.deviceId,
    issuedAt: issued.receipt.issuedAt,
    expiresAt: issued.receipt.expiresAt,
    record: { ...issued.receipt },
  });
  return issued.policy;
}
