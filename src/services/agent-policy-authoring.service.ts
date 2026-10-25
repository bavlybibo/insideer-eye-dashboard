import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { upsertPolicyOverrideVersion } from "@/repositories/soc/policy.repository";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentCommand } from "@/services/agent-control-plane/command.service";
import { recordPublishedPolicyVersion } from "@/services/soc/policy.service";
import type { AgentPolicyDocument } from "@/types/agent-control-plane";
import type { EditableAgentPolicy } from "@/types/agent-policy-authoring";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

export type { EditableAgentPolicy } from "@/types/agent-policy-authoring";

const supportedRuleIds = new Set([
  "IE-INT-001", "IE-INT-002", "IE-PROC-101", "IE-PROC-102", "IE-NET-201",
  "IE-NET-202", "IE-USB-301", "IE-DATA-401", "IE-DATA-402", "IE-DATA-403",
  "IE-DATA-404", "IE-POL-501", "IE-HEALTH-601",
]);

function validate(input: EditableAgentPolicy): EditableAgentPolicy {
  if (!["conservative", "balanced", "sensitive"].includes(input.risk.ruleProfile)) {
    throw new Error("Unsupported risk rule profile.");
  }
  if (!Number.isInteger(input.risk.minimumAlertScore) || input.risk.minimumAlertScore < 0 || input.risk.minimumAlertScore > 100) {
    throw new Error("Minimum alert score must be an integer from 0 to 100.");
  }
  if (!Number.isInteger(input.dashboardControls.maximumCommandTtlSeconds) || input.dashboardControls.maximumCommandTtlSeconds < 60 || input.dashboardControls.maximumCommandTtlSeconds > 3600) {
    throw new Error("Maximum command TTL must be between 60 and 3600 seconds.");
  }
  const ruleOverrides: Record<string, boolean> = {};
  for (const [id, enabled] of Object.entries(input.risk.ruleOverrides ?? {})) {
    if (supportedRuleIds.has(id) && typeof enabled === "boolean") ruleOverrides[id] = enabled;
  }
  const ruleModes: AgentPolicyDocument["risk"]["ruleModes"] = {};
  for (const [id, mode] of Object.entries(input.risk.ruleModes ?? {})) {
    if (supportedRuleIds.has(id) && ["disabled", "audit", "warn", "block"].includes(mode)) {
      ruleModes[id] = mode;
    }
  }
  if (!input.risk.allowBlockMode && Object.values(ruleModes).includes("block")) {
    throw new Error("Block rule modes require the explicit allowBlockMode policy gate.");
  }
  for (const [label, value] of Object.entries({
    normalLowPriorityDivisor: input.performance.normalLowPriorityDivisor,
    incidentLowPriorityDivisor: input.performance.incidentLowPriorityDivisor,
    conserveLowPriorityDivisor: input.performance.conserveLowPriorityDivisor,
    recoveryLowPriorityDivisor: input.performance.recoveryLowPriorityDivisor,
  })) {
    if (!Number.isInteger(value) || value < 1 || value > 16) throw new Error(`${label} must be an integer from 1 to 16.`);
  }
  if (!Number.isInteger(input.performance.highPriorityLatencyTargetMs) || input.performance.highPriorityLatencyTargetMs < 100 || input.performance.highPriorityLatencyTargetMs > 10_000) {
    throw new Error("High-priority latency target must be between 100 and 10000 ms.");
  }
  const validPolicyAction = (value: string) => ["allow", "audit", "warn", "block"].includes(value);
  if (!validPolicyAction(input.aiGovernance.defaultAction) || !validPolicyAction(input.sensitiveDataGuard.defaultAction)) {
    throw new Error("Endpoint governance action must be allow, audit, warn, or block.");
  }
  if (!["observe", "manage"].includes(input.endpointOperations.mode)) throw new Error("Unsupported endpoint operations mode.");
  if (!["observe", "pilot", "early", "broad", "manual"].includes(input.endpointOperations.patchRing)) throw new Error("Unsupported endpoint operations patch ring.");
  if (input.endpointOperations.autoReboot && input.endpointOperations.mode !== "manage") throw new Error("Automatic reboot requires manage endpoint-operations mode.");
  if (input.endpointOperations.selfHealingAutomaticActions && input.endpointOperations.mode !== "manage") throw new Error("Automatic self-healing requires manage endpoint-operations mode.");
  const approvedUsbDeviceHashes = [...new Set((input.deviceControls.approvedUsbDeviceHashes ?? [])
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[a-f0-9]{32,128}$/.test(value)))]
    .slice(0, 256);
  return {
    risk: { ...input.risk, ruleOverrides, ruleModes },
    capabilities: { ...input.capabilities },
    performance: { ...input.performance },
    privacy: {
      ...input.privacy,
      collectRawFileContent: false,
      collectScreenContent: false,
      collectKeystrokes: false,
      collectClipboardContent: false,
      collectMessageContent: false,
      hashFilePaths: true,
      hashUsbSerials: true,
    },
    deviceControls: {
      ...input.deviceControls,
      approvedUsbDeviceHashes,
    },
    dashboardControls: { ...input.dashboardControls },
    aiGovernance: {
      ...input.aiGovernance,
      collectPromptContent: false, collectUrlPath: false, collectPageContent: false, collectBrowserHistory: false,
    },
    sensitiveDataGuard: {
      ...input.sensitiveDataGuard,
      collectRawContent: false, collectClipboardContent: false, collectEmailBody: false, collectSubjectText: false, collectFullUrls: false,
    },
    endpointOperations: {
      ...input.endpointOperations,
      requiredSoftwareIds: [...new Set(input.endpointOperations.requiredSoftwareIds.map((value) => value.trim()).filter(Boolean))].slice(0, 256),
      prohibitedSoftwareIds: [...new Set(input.endpointOperations.prohibitedSoftwareIds.map((value) => value.trim()).filter(Boolean))].slice(0, 256),
      selfHealingRules: Object.fromEntries(Object.entries(input.endpointOperations.selfHealingRules).slice(0, 128)),
    },
  };
}

export async function updateLiveAgentPolicy(input: {
  scope: EntityScope;
  policyId: string;
  actor: SessionUser;
  correlationId: string;
  controls: EditableAgentPolicy;
}) {
  const controls = validate(input.controls);
  const repository = getAgentControlPlaneRepository();
  const agents = (await repository.listAgents(input.scope, 500)).filter((agent) => agent.policyId === input.policyId);
  if (!agents.length) throw new Error("No managed Agent is assigned to this policy.");

  const currentAgentVersion = Math.max(0, ...agents.map((agent) => Number.parseInt(agent.policyVersion, 10) || 0));
  const now = new Date().toISOString();
  const nextVersion = await upsertPolicyOverrideVersion({
    scope: input.scope,
    policyId: input.policyId,
    currentAgentVersion,
    controls,
    actorId: input.actor.id,
    observedAt: now,
  });

  await recordPublishedPolicyVersion({
    scope: input.scope,
    policyId: input.policyId,
    version: nextVersion,
    actorId: input.actor.id,
    controls,
    agents,
    observedAt: now,
  });

  for (const agent of agents) {
    await repository.updateAgent({
      ...agent,
      policyVersion: String(nextVersion),
      policyState: "pending",
      updatedAt: now,
    });
    await createAgentCommand({
      scope: input.scope,
      agentId: agent.id,
      actor: input.actor,
      correlationId: input.correlationId,
      command: {
        commandType: "refresh_policy",
        reason: `Apply ${input.policyId} v${nextVersion} dashboard-authored risk and control settings.`,
        idempotencyKey: `policy:${input.policyId}:${nextVersion}:${agent.id}`,
        expiresInMinutes: 30,
        parameters: { policyId: input.policyId, version: String(nextVersion) },
      },
    });
  }

  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.policy.updated",
    actorId: input.actor.id,
    actorType: "user",
    targetId: input.policyId,
    correlationId: input.correlationId,
    outcome: "success",
    details: { version: String(nextVersion), assignedAgents: agents.length, controls: JSON.stringify(controls) },
  });

  return { policyId: input.policyId, version: String(nextVersion), assignedAgents: agents.length, controls };
}
