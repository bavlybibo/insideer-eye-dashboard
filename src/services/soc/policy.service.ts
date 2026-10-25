import "server-only";

import {
  loadPolicyRollouts,
  loadPolicyVersions,
  persistPublishedPolicyVersion,
} from "@/repositories/soc/policy.repository";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { EditableAgentPolicy } from "@/types/agent-policy-authoring";
import type { AgentJsonObject, ManagedAgentRecord } from "@/types/agent-control-plane";
import type { PolicyRolloutRecord, PolicyVersionRecord } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

function rolloutStrategy(): PolicyRolloutRecord["strategy"] {
  return "broad";
}

export async function recordPublishedPolicyVersion(input: {
  scope: EntityScope;
  policyId: string;
  version: number;
  actorId: string;
  controls: EditableAgentPolicy;
  agents: ManagedAgentRecord[];
  observedAt: string;
}) {
  const rolloutId = createAgentControlPlaneId("policy_rollout");
  const jsonControls = JSON.parse(JSON.stringify(input.controls)) as AgentJsonObject;
  const versionRecord: PolicyVersionRecord = {
    policyId: input.policyId,
    version: input.version,
    state: "published",
    createdBy: input.actorId,
    createdAt: input.observedAt,
    publishedAt: input.observedAt,
    controls: jsonControls,
  };
  const rollout: PolicyRolloutRecord = {
    id: rolloutId,
    policyId: input.policyId,
    version: input.version,
    strategy: rolloutStrategy(),
    state: input.agents.length ? "running" : "completed",
    requestedBy: input.actorId,
    targetCount: input.agents.length,
    acknowledgedCount: 0,
    failedCount: 0,
    createdAt: input.observedAt,
    updatedAt: input.observedAt,
  };

  await persistPublishedPolicyVersion({
    scope: input.scope,
    policyId: input.policyId,
    actorId: input.actorId,
    observedAt: input.observedAt,
    versionRecord,
    rollout,
    agents: input.agents,
  });
  return { versionRecord, rollout };
}

export async function listPolicyVersions(scope: EntityScope, policyId?: string) {
  const rows = await loadPolicyVersions(scope, policyId);
  return rows.map((row) => row.record);
}

export async function listPolicyRollouts(scope: EntityScope, policyId?: string) {
  const rows = await loadPolicyRollouts(scope, policyId);
  return rows.map((row) => {
    const acknowledged = row.targetStates.filter((state) => state === "acknowledged").length;
    const failed = row.targetStates.filter((state) => state === "failed").length;
    const state: PolicyRolloutRecord["state"] = row.targetCount > 0 && acknowledged === row.targetCount
      ? "completed"
      : failed > 0 && acknowledged + failed === row.targetCount
        ? "partial"
        : "running";
    return {
      ...row.record,
      acknowledgedCount: acknowledged,
      failedCount: failed,
      state,
      updatedAt: new Date().toISOString(),
    };
  });
}
