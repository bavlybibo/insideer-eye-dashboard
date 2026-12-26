import "server-only";

import { getAgentControlPlaneConfig, getAgentTargetVersion } from "@/lib/agents/config";
import { approvedWindowsHost, monitoringPilot } from "@/lib/agents/monitoring-pilot";
import type { DevicePeerIdentity } from "@/lib/agents/device-identity-core";
import { hasIncompatiblePlatformCapability } from "@/lib/agents/platform-capabilities";
import {
  createAgentCredential,
  createEnrollmentToken,
  hashOpaqueSecret,
  verifyOpaqueSecret,
} from "@/lib/agents/secrets";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import {
  agentControlPlaneBaseUrl,
  createAgentControlPlaneId,
  createBootstrapCommand,
  publicAgentEnrollment,
  scopeMatches,
} from "@/services/agent-control-plane/shared";
import type {
  AgentEnrollmentBootstrapContract,
  AgentEnrollmentExchange,
  AgentEnrollmentExchangeInput,
  ManagedAgentRecord,
  StoredAgentCredential,
  StoredAgentEnrollment,
} from "@/types/agent-control-plane";
import type { AgentEnrollmentRequest } from "@/types/agent-management";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

// Explicit public projection shared by initial enrollment and idempotent lookup.
// Only the first successful creation may add the one-time token.
function bootstrapFields(record: StoredAgentEnrollment) {
  return {
    id: record.id,
    state: record.state,
    tokenPrefix: record.tokenPrefix,
    expiresAt: record.expiresAt,
    apiBaseUrl: agentControlPlaneBaseUrl(),
    os: record.os,
    architecture: record.architecture,
    channel: record.channel,
    policyId: record.policyId,
    departmentId: record.departmentId,
    siteId: record.siteId,
    auditReference: record.auditReference,
    contractVersion: "agent-control-v1",
    checksum: "pending-signed-artifact-manifest",
    certificateMode: "bearer_credential",
    createdAt: record.createdAt,
  } as const;
}

export async function createAgentEnrollment(input: {
  scope: EntityScope;
  actor: Pick<SessionUser, "id" | "name" | "role">;
  request: AgentEnrollmentRequest;
  correlationId: string;
}): Promise<AgentEnrollmentBootstrapContract> {
  const repository = getAgentControlPlaneRepository();
  const existing = await repository.findEnrollmentByIdempotency(input.scope, input.request.idempotencyKey);
  if (existing) {
    return {
      ...input.scope,
      ...bootstrapFields(existing),
      command: "Enrollment token was already shown and cannot be retrieved again.",
      rawTokenAvailable: false,
    };
  }

  const now = new Date();
  const { token, prefix } = createEnrollmentToken();
  const enrollmentId = createAgentControlPlaneId("enr");
  const expiresAt = new Date(now.getTime() + input.request.expiresInMinutes * 60_000).toISOString();
  const auditReference = createAgentControlPlaneId("AUD_AGT_ENROLL");
  const record: StoredAgentEnrollment = {
    ...input.scope,
    id: enrollmentId,
    state: "contract_generated",
    hostname: input.request.hostname?.trim() || "Pending endpoint hostname",
    os: input.request.os,
    architecture: input.request.architecture,
    channel: input.request.channel,
    policyId: input.request.policyId,
    departmentId: input.request.departmentId,
    departmentName: input.request.departmentId.replaceAll("_", " "),
    siteId: input.request.siteId,
    siteName: input.request.siteId.replaceAll("_", " "),
    enrollmentMethod: input.request.enrollmentMethod,
    tokenHash: hashOpaqueSecret(token),
    tokenPrefix: prefix,
    expiresAt,
    requestedBy: input.actor.id,
    reason: input.request.reason,
    idempotencyKey: input.request.idempotencyKey,
    auditReference,
    lastTransitionAt: now.toISOString(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  const created = await repository.createEnrollment(record);
  if (!created.created) {
    return createAgentEnrollment(input);
  }
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.enrollment.created",
    actorId: input.actor.id,
    actorType: "user",
    targetId: record.id,
    correlationId: input.correlationId,
    outcome: "success",
    details: { tokenPrefix: prefix, expiresAt, enrollmentMethod: record.enrollmentMethod },
  });

  return {
    ...input.scope,
    ...bootstrapFields(record),
    enrollmentToken: token,
    command: createBootstrapCommand({ id: record.id, os: record.os }),
    rawTokenAvailable: true,
  };
}

export async function listAgentEnrollments(scope: EntityScope, limit = 100) {
  const repository = getAgentControlPlaneRepository();
  const records = await repository.listEnrollments(scope, limit);
  const now = new Date();
  const output: Array<ReturnType<typeof publicAgentEnrollment>> = [];
  for (const record of records) {
    if (new Date(record.expiresAt) <= now && !["connected", "cancelled", "failed", "expired"].includes(record.state)) {
      const expired = {
        ...record,
        state: "expired" as const,
        lastTransitionAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
      await repository.updateEnrollment(expired);
      await auditAgentControlPlaneEvent({
        ...scope,
        type: "agent.enrollment.expired",
        actorType: "system",
        targetId: record.id,
        correlationId: createAgentControlPlaneId("corr"),
        outcome: "failure",
        details: { expiresAt: record.expiresAt, tokenPrefix: record.tokenPrefix },
      });
      output.push(publicAgentEnrollment(expired));
    } else {
      output.push(publicAgentEnrollment(record));
    }
  }
  return output;
}

export async function getAgentEnrollment(scope: EntityScope, enrollmentId: string) {
  const record = await getAgentControlPlaneRepository().findEnrollmentById(enrollmentId);
  return record && scopeMatches(record, scope) ? publicAgentEnrollment(record) : null;
}

export async function cancelAgentEnrollment(input: {
  scope: EntityScope;
  enrollmentId: string;
  actorId: string;
  reason: string;
  correlationId: string;
}) {
  const repository = getAgentControlPlaneRepository();
  const record = await repository.findEnrollmentById(input.enrollmentId);
  if (!record || !scopeMatches(record, input.scope)) {
    throw new AgentControlPlaneError("ENROLLMENT_NOT_FOUND", "Enrollment not found.", 404);
  }
  if (record.consumedAt || record.state === "connected") {
    throw new AgentControlPlaneError("ENROLLMENT_ALREADY_USED", "A consumed enrollment cannot be cancelled.", 409);
  }
  const now = new Date().toISOString();
  const next = { ...record, state: "cancelled" as const, cancelledAt: now, lastTransitionAt: now, updatedAt: now };
  await repository.updateEnrollment(next);
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.enrollment.cancelled",
    actorId: input.actorId,
    actorType: "user",
    targetId: record.id,
    correlationId: input.correlationId,
    outcome: "success",
    details: { reason: input.reason },
  });
  return publicAgentEnrollment(next);
}

export async function exchangeAgentEnrollment(
  input: AgentEnrollmentExchangeInput,
  correlationId: string,
  peer?: DevicePeerIdentity | null,
): Promise<AgentEnrollmentExchange> {
  const config = getAgentControlPlaneConfig();
  const normalizedVersion = input.agent.version.toLowerCase();
  if (normalizedVersion.includes("simulator") || normalizedVersion.includes("demo")) {
    throw new AgentControlPlaneError("ACCESS_DENIED", "Only signed live Agent builds may enroll.", 403);
  }
  const repository = getAgentControlPlaneRepository();
  const enrollment = await repository.findEnrollmentById(input.enrollmentId);
  if (!enrollment) throw new AgentControlPlaneError("ENROLLMENT_NOT_FOUND", "Enrollment contract was not found.", 404);
  if (new Date(enrollment.expiresAt) <= new Date()) {
    throw new AgentControlPlaneError("ENROLLMENT_EXPIRED", "Enrollment contract expired.", 410);
  }
  if (enrollment.consumedAt || enrollment.state === "connected" || enrollment.state === "waiting_for_heartbeat") {
    await auditAgentControlPlaneEvent({
      ...enrollment,
      type: "agent.enrollment.reuse_attempt",
      actorType: "collector",
      targetId: enrollment.id,
      correlationId,
      outcome: "failure",
      details: { tokenPrefix: enrollment.tokenPrefix },
    });
    throw new AgentControlPlaneError("ENROLLMENT_ALREADY_USED", "Enrollment token has already been used.", 409);
  }
  if (["cancelled", "failed", "expired"].includes(enrollment.state)) {
    throw new AgentControlPlaneError("ENROLLMENT_EXPIRED", "Enrollment contract is no longer active.", 410);
  }
  if (!verifyOpaqueSecret(input.enrollmentToken, enrollment.tokenHash)) {
    throw new AgentControlPlaneError("AUTHENTICATION_FAILED", "Enrollment token is invalid.", 401);
  }
  if (input.device.os !== enrollment.os || input.device.architecture !== enrollment.architecture) {
    throw new AgentControlPlaneError("SCOPE_MISMATCH", "Endpoint platform does not match the enrollment contract.", 403);
  }

  if (hasIncompatiblePlatformCapability(enrollment.os, input.agent.capabilities)) {
    throw new AgentControlPlaneError("CAPABILITY_PLATFORM_MISMATCH", "Provider capability does not match the enrolled platform.", 422);
  }
  const now = new Date();
  const existingAgent = await repository.getAgentByDeviceId(enrollment, input.device.deviceId);
  if (monitoringPilot()) {
    const host = approvedWindowsHost(process.env.AGENT_PILOT_ROSTER ?? "", peer?.fingerprintSha256 ?? "");
    if (!host || enrollment.policyId !== "policy_service_health" || config.authMode !== "mtls-proxy" || existingAgent || host !== enrollment.hostname.toLowerCase()
        || host !== input.device.hostname.toLowerCase() || input.device.os !== "windows" || input.device.architecture !== "x64"
        || input.agent.channel !== "preview" || enrollment.channel !== "preview"
        || input.agent.capabilities.length !== 1 || input.agent.capabilities[0] !== "health") {
      throw new AgentControlPlaneError("PILOT_BINDING_REQUIRED", "Check the approved certificate, Windows hostname, preview channel and new device identity.", 403);
    }
  }
  const deviceFingerprint = config.authMode === "mtls-proxy" ? peer?.fingerprintSha256 : undefined;
  if (config.authMode === "mtls-proxy") {
    if (!deviceFingerprint || !/^[a-f0-9]{64}$/.test(deviceFingerprint)) {
      throw new AgentControlPlaneError("AGENT_MTLS_IDENTITY_REQUIRED", "Enrollment requires a verified client certificate.", 401);
    }
    if (existingAgent || !enrollment.hostname || enrollment.hostname.toLowerCase() !== input.device.hostname.toLowerCase()) {
      throw new AgentControlPlaneError("SCOPE_MISMATCH", "Use the authorized hostname and a new device. Rotate existing identities separately.", 403);
    }
  }
  const agentId = existingAgent?.id ?? createAgentControlPlaneId("agent");
  const previousCredential = existingAgent
    ? await repository.getLatestCredentialForAgent(enrollment, existingAgent.id)
    : null;
  const issued = createAgentCredential();
  const credentialExpiresAt = new Date(now.getTime() + config.credentialTtlDays * 86_400_000).toISOString();
  const credential: StoredAgentCredential = {
    tenantId: enrollment.tenantId,
    organizationId: enrollment.organizationId,
    environmentId: enrollment.environmentId,
    id: createAgentControlPlaneId("agent_credential"),
    agentId,
    keyId: issued.keyId,
    secretHash: hashOpaqueSecret(issued.secret),
    secretPrefix: issued.prefix,
    issuedAt: now.toISOString(),
    expiresAt: credentialExpiresAt,
    rotationNumber: (previousCredential?.rotationNumber ?? 0) + 1,
  };
  const sensorStates = input.agent.capabilities.map((capability) => ({
    id: capability,
    state: "starting" as const,
    supported: true,
  }));
  const agent: ManagedAgentRecord = {
    ...(existingAgent ?? {
      tenantId: enrollment.tenantId,
      organizationId: enrollment.organizationId,
      environmentId: enrollment.environmentId,
      id: agentId,
      deviceId: input.device.deviceId,
      firstConnectedAt: now.toISOString(),
      owner: "Unassigned",
      createdAt: now.toISOString(),
    }),
    tenantId: enrollment.tenantId,
    organizationId: enrollment.organizationId,
    environmentId: enrollment.environmentId,
    id: agentId,
    deviceId: input.device.deviceId,
    enrollmentId: enrollment.id,
    hostname: input.device.hostname,
    os: input.device.os,
    architecture: input.device.architecture,
    channel: input.agent.channel,
    version: input.agent.version,
    latestVersion: getAgentTargetVersion(enrollment.os),
    status: "enrolling",
    enabled: true,
    healthScore: 0,
    policyId: enrollment.policyId,
    policyVersion: config.policyVersion,
    policyState: "pending",
    telemetryState: "not_available",
    queuedTelemetryEvents: 0,
    departmentId: enrollment.departmentId,
    departmentName: enrollment.departmentName,
    siteId: enrollment.siteId,
    siteName: enrollment.siteName,
    installationSource: enrollment.enrollmentMethod === "golden_image" ? "image" : enrollment.enrollmentMethod,
    capabilities: input.agent.capabilities,
    sensorStates,
    integrityState: "unknown",
    lastError: undefined,
    updatedAt: now.toISOString(),
  };
  const consumedEnrollment: StoredAgentEnrollment = {
    ...enrollment,
    hostname: input.device.hostname,
    state: "waiting_for_heartbeat",
    consumedAt: now.toISOString(),
    lastTransitionAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  await repository.consumeEnrollmentAndCreateAgent({
    enrollment: consumedEnrollment, agent, credential,
    ...(deviceFingerprint ? { deviceFingerprint } : {}),
  });
  await auditAgentControlPlaneEvent({
    ...enrollment,
    type: "agent.enrollment.consumed",
    actorId: agentId,
    actorType: "collector",
    targetId: enrollment.id,
    correlationId,
    outcome: "success",
    details: {
      agentId,
      deviceId: agent.deviceId,
      credentialPrefix: credential.secretPrefix,
      reEnrollment: Boolean(existingAgent),
      rotationNumber: credential.rotationNumber,
    },
  });
  await auditAgentControlPlaneEvent({
    ...enrollment,
    type: "agent.credential.issued",
    actorId: agentId,
    actorType: "system",
    targetId: agentId,
    correlationId,
    outcome: "success",
    details: { keyId: credential.keyId, expiresAt: credential.expiresAt },
  });

  return {
    scope: {
      tenantId: enrollment.tenantId,
      organizationId: enrollment.organizationId,
      environmentId: enrollment.environmentId,
    },
    agentId,
    deviceId: input.device.deviceId,
    credential: issued.credential,
    credentialExpiresAt,
    heartbeatIntervalSeconds: config.heartbeatIntervalSeconds,
    commandPollIntervalSeconds: config.commandPollIntervalSeconds,
    eventBatchMaximum: config.eventBatchMaximum,
    policy: { id: agent.policyId, version: agent.policyVersion },
    serverTime: now.toISOString(),
    contractVersion: "agent-control-v1",
  };
}
