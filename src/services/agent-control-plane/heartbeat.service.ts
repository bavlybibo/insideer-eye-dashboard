import "server-only";

import { projectAgentTelemetry } from "@/domain/truth/agent-telemetry";

import {
  AUTHORITY_RECEIPT_LIFETIME_MINUTES,
  CONTRACT_AUTHORITY_BUNDLE_SHA256,
  CONTRACT_AUTHORITY_VERSION,
  HEARTBEAT_RECEIPT_PROTOCOL,
} from "@/config/connected-experience";
import { getAgentControlPlaneConfig, getAgentTargetVersion } from "@/lib/agents/config";
import { hasIncompatiblePlatformCapability } from "@/lib/agents/platform-capabilities";
import { calculateAgentStatus, calculateHealthScore } from "@/lib/agents/status";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { agentCapabilityIds } from "@/types/agent-control-plane/common";
import type {
  AgentHeartbeatInput,
  AgentIdentity,
  ManagedAgentRecord,
  StoredAgentHeartbeat,
  HeartbeatAuthorityReceipt,
} from "@/types/agent-control-plane";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";

async function authorityReceipt(
  identity: AgentIdentity,
  input: AgentHeartbeatInput,
  correlationId: string,
  receivedAt: string,
): Promise<HeartbeatAuthorityReceipt> {
  const receipt: HeartbeatAuthorityReceipt = {
    schemaVersion: "1.1",
    protocol: HEARTBEAT_RECEIPT_PROTOCOL,
    receiptId: createAgentControlPlaneId("hbr"),
    heartbeatId: input.heartbeatId,
    correlationId,
    authorityVersion: CONTRACT_AUTHORITY_VERSION,
    authorityBundleSha256: CONTRACT_AUTHORITY_BUNDLE_SHA256,
    receivedAt,
    expiresAt: new Date(new Date(receivedAt).getTime() + AUTHORITY_RECEIPT_LIFETIME_MINUTES * 60 * 1000).toISOString(),
  };
  await getAgentControlPlaneRepository().insertAuthorityReceipt({
    ...identity,
    id: receipt.receiptId,
    receiptType: "heartbeat",
    protocol: receipt.protocol,
    subjectId: input.heartbeatId,
    correlationId,
    authorityVersion: receipt.authorityVersion,
    authorityBundleSha256: receipt.authorityBundleSha256,
    audienceDeviceId: identity.deviceId,
    issuedAt: receipt.receivedAt,
    expiresAt: receipt.expiresAt,
    record: { ...receipt },
  });
  return receipt;
}

export async function processAgentHeartbeat(
  identity: AgentIdentity,
  input: AgentHeartbeatInput,
  correlationId: string,
) {
  const repository = getAgentControlPlaneRepository();
  const existing = await repository.getAgent(identity, identity.agentId);
  if (!existing) throw new AgentControlPlaneError("AGENT_NOT_FOUND", "Agent was not found.", 404);
  if (hasIncompatiblePlatformCapability(existing.os, input.agent.capabilities ?? [])) {
    throw new AgentControlPlaneError(
      "CAPABILITY_PLATFORM_MISMATCH",
      "Provider capability does not match the enrolled platform.",
      422,
    );
  }
  const sessionProvider =
    existing.os === "windows" ? "windows_scm_wts" : existing.os === "linux" ? "linux_logind" : null;
  if (
    input.sessionPresence?.some(
      (session) =>
        session.provider !== sessionProvider ||
        (existing.os === "linux" && (session.providerState !== "reconciled" || session.sessionType === "rdp")),
    )
  ) {
    throw new AgentControlPlaneError(
      "CAPABILITY_PLATFORM_MISMATCH",
      "Session evidence does not match the enrolled platform.",
      422,
    );
  }
  const receivedAt = new Date().toISOString();
  const heartbeat: StoredAgentHeartbeat = {
    ...identity,
    ...input,
    id: input.heartbeatId,
    agentId: identity.agentId,
    receivedAt,
  };
  const inserted = await repository.insertHeartbeat(heartbeat);
  if (!inserted.created) {
    const interval = getAgentControlPlaneConfig().heartbeatIntervalSeconds;
    return {
      accepted: true,
      duplicate: true,
      serverTime: receivedAt,
      nextHeartbeatInSeconds: interval,
      nextHeartbeatIntervalSeconds: interval,
      receipt: await authorityReceipt(identity, input, correlationId, receivedAt),
    };
  }

  // Capability truth comes from the Agent contract, never from a version threshold.
  // Enrollment capabilities remain authoritative for older Agents; newer Agents may
  // explicitly refresh their advertised set in heartbeat after an in-place upgrade.
  const reportedCapabilities = input.agent.capabilities?.filter((capability) =>
    agentCapabilityIds.includes(capability),
  );
  const capabilities =
    input.agent.capabilities !== undefined ? [...new Set(reportedCapabilities ?? [])] : existing.capabilities;
  const next: ManagedAgentRecord = {
    ...existing,
    version: input.agent.version,
    latestVersion: getAgentTargetVersion(existing.os),
    capabilities,
    lastHeartbeatAt: receivedAt,
    // lastEventAt is updated by ingestion only; a pending queue is not persistence evidence.
    policyId: input.policy.id,
    policyVersion: input.policy.version,
    policyState: input.policy.state,
    telemetryState: existing.telemetryState,
    queuedTelemetryEvents: input.telemetry.queueDepth,
    agentResources: { cpuPercent: input.resources.cpuPercent, memoryBytes: input.resources.memoryBytes },
    sensorStates: capabilities.map((capability) => {
      const observed = input.sensors.find((sensor) => sensor.id === capability);
      if (observed) return { ...observed, supported: true };
      const previous = existing.sensorStates.find((sensor) => sensor.id === capability);
      if (previous) return previous;
      return { id: capability, state: "not_supported" as const, supported: false };
    }),
    integrityState: input.integrity.state,
    queueIntegrityHash: input.integrity.queueHeadHash,
    lastIntegrityVerifiedAt: input.integrity.state === "verified" ? receivedAt : existing.lastIntegrityVerifiedAt,
    lastError: input.lastError ?? undefined,
    healthScore: calculateHealthScore(input, 0),
    updatedAt: receivedAt,
  };
  const persistedEvent = await getInsiderRiskRepository().getLatestDeviceTelemetryEvent(identity, identity.deviceId);
  next.telemetryState = projectAgentTelemetry(
    next,
    persistedEvent,
    new Date(receivedAt),
    getAgentControlPlaneConfig().heartbeatOfflineSeconds,
  );
  next.status = calculateAgentStatus(next, new Date(receivedAt));
  await repository.updateAgent(next);

  if (existing.status === "offline" && next.status !== "offline") {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "agent.heartbeat.restored",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: identity.agentId,
      correlationId,
      outcome: "success",
      details: { previousStatus: existing.status, currentStatus: next.status, receivedAt },
    });
  }
  if (existing.policyState !== "acknowledged" && next.policyState === "acknowledged") {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "agent.policy.acknowledged",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: identity.agentId,
      correlationId,
      outcome: "success",
      details: { policyId: next.policyId, policyVersion: next.policyVersion },
    });
  }

  const enrollment = await repository.findEnrollmentById(existing.enrollmentId);
  if (enrollment && enrollment.state !== "connected") {
    await repository.updateEnrollment({
      ...enrollment,
      state: "connected",
      lastTransitionAt: receivedAt,
      updatedAt: receivedAt,
    });
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "agent.connected",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: identity.agentId,
      correlationId,
      outcome: "success",
      details: { firstHeartbeatAt: receivedAt, version: input.agent.version },
    });
  }
  if (input.integrity.state === "warning" || input.integrity.state === "failed") {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "agent.integrity.warning",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: identity.agentId,
      correlationId,
      outcome: input.integrity.state === "failed" ? "failure" : "pending",
      details: { integrityState: input.integrity.state, queueHashPresent: Boolean(input.integrity.queueHeadHash) },
    });
  }
  const interval = getAgentControlPlaneConfig().heartbeatIntervalSeconds;
  return {
    accepted: true,
    duplicate: false,
    serverTime: receivedAt,
    nextHeartbeatInSeconds: interval,
    nextHeartbeatIntervalSeconds: interval,
    status: next.status,
    healthScore: next.healthScore,
    policyAcknowledged: next.policyState === "acknowledged",
    receipt: await authorityReceipt(identity, input, correlationId, receivedAt),
  };
}
