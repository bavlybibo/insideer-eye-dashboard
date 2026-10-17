import "server-only";

import { missingCapabilitiesForAgentCommand } from "@/lib/agents/capabilities";
import { evaluateFilePolicy, readinessForPolicy } from "@/lib/file-policy-evaluator";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import {
  createFilePolicyMatchRecord,
  createFilePolicyRecord,
  filePolicyMatchExists,
  getFilePolicyWorkspaceRecords,
  listFilePolicyRecords,
  updateFilePolicyRevision,
} from "@/repositories/file-policy.repository";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { createAgentCommand } from "@/services/agent-control-plane/command-create.service";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { FilePolicy, FilePolicyMatch, FilePolicyWorkspace, FilePolicyWriteInput } from "@/types/file-policy";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

async function readinessWithLiveProviders(scope: EntityScope, policy: FilePolicy | FilePolicyWriteInput) {
  const base = readinessForPolicy({ ...policy, state: policy.state });
  if (!base.matchable) return { ...base, providerReady: false, enforcementReady: false };

  const repository = getAgentControlPlaneRepository();
  const agents = (await repository.listAgents(scope, 500)).filter((agent) =>
    agent.enabled &&
    agent.telemetryState !== "disabled" &&
    agent.telemetryState !== "not_available" &&
    (!policy.endpointIds.length || policy.endpointIds.includes(agent.id) || policy.endpointIds.includes(agent.deviceId)),
  );
  const limitations = [...base.limitations];
  if (!agents.length) {
    limitations.push("No enabled managed Agent with available telemetry is present in the selected endpoint scope.");
    return { ...base, state: "DEGRADED" as const, providerReady: false, enforcementReady: false, limitations };
  }

  const needsDataMovement = policy.conditions.some((condition) =>
    ["sha256", "file_identity", "path_hash", "motw_zone", "extension"].includes(condition.kind),
  );
  const needsRemovableCorrelation = policy.conditions.some((condition) =>
    condition.kind === "removable_destination" || condition.kind === "usb_device_identity",
  );
  const commandType = policy.action === "block_hash" ? "block_file_hash"
    : policy.action === "removable_read_only" ? "set_removable_read_only" : undefined;

  let providerReady = true;
  let enforcementReady = base.enforcementReady;
  for (const agent of agents) {
    const agentPolicy = await repository.getPolicy(scope, agent.id);
    if (!agentPolicy) {
      providerReady = false;
      enforcementReady = false;
      limitations.push(`${agent.hostname}: no acknowledged Agent policy is available.`);
      continue;
    }
    if (needsDataMovement && (!agent.capabilities.includes("data_movement") || !agentPolicy.capabilities.dataMovement)) {
      providerReady = false;
      limitations.push(`${agent.hostname}: data movement evidence provider is not enabled.`);
    }
    if (needsRemovableCorrelation && (
      !agent.capabilities.includes("removable_transfer_correlation") ||
      !agentPolicy.capabilities.removableTransferCorrelation
    )) {
      providerReady = false;
      limitations.push(`${agent.hostname}: removable transfer correlation provider is not enabled.`);
    }
    if (commandType) {
      const commandAllowed = commandType === "block_file_hash"
        ? agentPolicy.dashboardControls.allowBlockFileHash
        : agentPolicy.dashboardControls.allowSetRemovableReadOnly;
      if (missingCapabilitiesForAgentCommand(agent, commandType).length || !commandAllowed) {
        enforcementReady = false;
        limitations.push(`${agent.hostname}: ${commandType} is unavailable under current Agent capabilities or policy.`);
      }
    }
  }
  enforcementReady = providerReady && enforcementReady;
  const state = !providerReady ? "DEGRADED" as const
    : policy.mode === "preview" ? "PROVIDER_READY" as const
    : enforcementReady ? "ENFORCEMENT_READY" as const : "DEGRADED" as const;
  return { ...base, state, providerReady, enforcementReady, limitations: [...new Set(limitations)] };
}

async function policyWriteError(scope: EntityScope, input: FilePolicyWriteInput) {
  const readiness = readinessForPolicy({ ...input, state: input.state });
  if (input.state === "enabled" && !readiness.matchable) {
    return `Enabled policy contains unsupported conditions: ${readiness.limitations.join(" ") || "condition provider unavailable"}`;
  }
  if (input.state === "enabled" && input.mode === "enforce" && !readiness.enforcementReady) {
    return `Policy action cannot be enforced: ${readiness.limitations.join(" ") || "action provider unavailable"}`;
  }
  if (input.action === "block_hash" && !input.conditions.some((condition) => condition.kind === "sha256" || condition.kind === "motw_zone")) {
    return "Hash blocking requires an exact SHA-256 condition or MOTW condition whose matched event supplies SHA-256.";
  }
  if (input.action === "removable_read_only" && !input.conditions.some((condition) =>
    condition.kind === "removable_destination" || condition.kind === "usb_device_identity")) {
    return "Removable read-only requires removable-destination or USB-device evidence.";
  }
  if (input.state === "enabled") {
    const liveReadiness = await readinessWithLiveProviders(scope, input);
    if (!liveReadiness.providerReady) {
      return `Policy provider is not ready: ${liveReadiness.limitations.join(" ") || "scoped Agent provider unavailable"}`;
    }
    if (input.mode === "enforce" && !liveReadiness.enforcementReady) {
      return `Policy action is not ready on the scoped Agent provider: ${liveReadiness.limitations.join(" ")}`;
    }
  }
  return undefined;
}

export async function getFilePolicyWorkspace(scope: EntityScope): Promise<FilePolicyWorkspace> {
  const records = await getFilePolicyWorkspaceRecords(scope);
  const policies = await Promise.all(records.policies.map(async (policy) => {
    const policyMatches = records.matches.filter((match) => match.policyId === policy.id);
    return {
      ...policy,
      readiness: await readinessWithLiveProviders(scope, policy),
      matchCount: policyMatches.length,
      lastMatchAt: policyMatches[0]?.matchedAt,
    };
  }));
  return { generatedAt: new Date().toISOString(), policies, matches: records.matches };
}

export async function createFilePolicy(scope: EntityScope, actorId: string, input: FilePolicyWriteInput) {
  const error = await policyWriteError(scope, input);
  if (error) throw new Error(error);
  const now = new Date().toISOString();
  const policy = await createFilePolicyRecord({
    ...scope,
    id: createAgentControlPlaneId("file_policy"),
    name: input.name,
    description: input.description,
    state: input.state,
    mode: input.mode,
    conditions: input.conditions,
    action: input.action,
    priority: input.priority,
    endpointIds: input.endpointIds,
    reason: input.reason,
    createdBy: actorId,
    updatedBy: actorId,
    createdAt: now,
    updatedAt: now,
    revision: 1,
  });
  return { ...policy, readiness: await readinessWithLiveProviders(scope, policy) };
}

export async function updateFilePolicy(scope: EntityScope, policyId: string, actorId: string, input: FilePolicyWriteInput) {
  const error = await policyWriteError(scope, input);
  if (error) throw new Error(error);
  const policy = await updateFilePolicyRevision(scope, policyId, input.expectedRevision, (current) => {
    const now = new Date().toISOString();
    return {
      ...current,
      name: input.name,
      description: input.description,
      state: input.state,
      mode: input.mode,
      conditions: input.conditions,
      action: input.action,
      priority: input.priority,
      endpointIds: input.endpointIds,
      reason: input.reason,
      updatedBy: actorId,
      updatedAt: now,
      revision: current.revision + 1,
    };
  });
  return { ...policy, readiness: await readinessWithLiveProviders(scope, policy) };
}

function eventHash(event: NormalizedTelemetryEvent) {
  return event.file?.sha256 ?? event.behavior?.fileIdentity?.sha256;
}

function actionSummary(policy: FilePolicy, event: NormalizedTelemetryEvent) {
  const truth = event.behavior?.truthClass ?? "OBSERVED";
  return `${policy.name} matched ${event.eventType} as ${truth}; ${policy.mode === "preview" ? "no endpoint action requested" : `${policy.action} requested`}.`;
}

export async function evaluateFilePoliciesForTelemetry(
  identity: EntityScope & { agentId: string; deviceId: string },
  event: NormalizedTelemetryEvent,
) {
  const repository = getAgentControlPlaneRepository();
  const managedAgent = await repository.getAgent(identity, identity.agentId);
  if (!managedAgent || !managedAgent.enabled || managedAgent.deviceId !== identity.deviceId) return 0;
  const policies = (await listFilePolicyRecords(identity)).filter((policy) => policy.state === "enabled");
  let matched = 0;
  for (const policy of policies) {
    if (
      !evaluateFilePolicy(policy, event, identity.agentId).matched ||
      await filePolicyMatchExists(identity, policy.id, policy.revision, event.eventId)
    ) continue;
    matched += 1;
    const now = new Date().toISOString();
    let actionState: FilePolicyMatch["actionState"] = policy.mode === "preview" ? "preview" : "recorded";
    let commandId: string | undefined;
    let verification = policy.mode === "preview" ? "Preview match persisted; no endpoint mutation was requested." : "Policy match persisted.";
    let rollback: string | undefined;
    if (policy.mode === "enforce" && (policy.action === "block_hash" || policy.action === "removable_read_only")) {
      const sha256 = eventHash(event);
      try {
        if (policy.action === "block_hash" && !sha256) throw new Error("Matched event did not carry SHA-256; hash block was not requested.");
        const command = await createAgentCommand({
          scope: identity,
          agentId: identity.agentId,
          actor: { id: "system:file-policy-v1", role: "super_admin" },
          correlationId: event.correlationId,
          command: {
            commandType: policy.action === "block_hash" ? "block_file_hash" : "set_removable_read_only",
            reason: `${policy.reason} Policy ${policy.id} revision ${policy.revision}; source event ${event.eventId}.`,
            idempotencyKey: `file-policy:${policy.id}:${policy.revision}:${event.eventId}`,
            expiresInMinutes: 30,
            parameters: sha256 ? { sha256 } : {},
          },
        });
        commandId = command.id;
        actionState = command.state === "approval_pending" ? "approval_pending" : "queued";
        verification = "Awaiting terminal Agent command receipt.";
        rollback = policy.action === "block_hash" ? "unblock_file_hash" : "restore_removable_write_access";
      } catch (error) {
        actionState = "unavailable";
        verification = error instanceof Error ? error.message : "Enforcement provider was unavailable.";
      }
    }
    const match: FilePolicyMatch = {
      ...identity,
      id: createAgentControlPlaneId("file_policy_match"),
      policyId: policy.id,
      policyRevision: policy.revision,
      eventId: event.eventId,
      agentId: identity.agentId,
      deviceId: identity.deviceId,
      truthClass: event.behavior?.truthClass ?? "OBSERVED",
      action: policy.action,
      actionState,
      commandId,
      summary: actionSummary(policy, event),
      verification,
      rollback,
      matchedAt: now,
      event: {
        eventType: event.eventType,
        occurredAt: event.occurredAt,
        file: event.file,
        behavior: event.behavior,
        usb: event.usb,
      },
    };
    await createFilePolicyMatchRecord(match);
  }
  return matched;
}

export async function previewFilePolicy(scope: EntityScope, policyId: string) {
  const policies = await listFilePolicyRecords(scope);
  const policy = policies.find((candidate) => candidate.id === policyId);
  if (!policy) throw new Error("File policy was not found.");
  const events = await getInsiderRiskRepository().listTelemetryEvents(scope, 2_000);
  const agents = await getAgentControlPlaneRepository().listAgents(scope, 500);
  const byDevice = new Map(agents.map((agent) => [agent.deviceId, agent.id]));
  const matches = events.filter((event) => evaluateFilePolicy(
    { ...policy, state: "enabled" }, event, byDevice.get(event.deviceId ?? "") ?? "unknown",
  ).matched);
  return {
    policyId,
    revision: policy.revision,
    evaluatedEvents: events.length,
    matchedEvents: matches.length,
    unevaluableConditions: readinessForPolicy(policy).conditions.filter((condition) => condition.support === "UNSUPPORTED"),
    statement: "Historical preview records what matched available evidence; it does not claim an endpoint action would definitely have blocked.",
    samples: matches.slice(0, 25).map((event) => ({
      eventId: event.eventId,
      eventType: event.eventType,
      occurredAt: event.occurredAt,
      truthClass: event.behavior?.truthClass ?? "OBSERVED",
      deviceId: event.deviceId,
    })),
  };
}

