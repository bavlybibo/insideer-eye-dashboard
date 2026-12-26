import "server-only";
import { telemetryEventTypes } from "@/types/insider-risk";

import { projectAgentTelemetry } from "@/domain/truth/agent-telemetry";

import { DEFAULT_ENTITY_SCOPE } from "@/config/tenant-defaults";
import { getAgentControlPlaneConfig, getAgentTargetVersion } from "@/lib/agents/config";
import { calculateAgentStatus, heartbeatAge } from "@/lib/agents/status";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { listAgentEnrollments } from "@/services/agent-control-plane/enrollment.service";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type {
  AgentDetail,
  AgentPrivacyReceipt,
  AgentRuntimeTruthState,
  ManagedAgentRecord,
} from "@/types/agent-control-plane";
import type {
  AgentBackendReadinessItem,
  AgentManagementWorkspaceData,
} from "@/types/agent-management";
import type { EntityScope } from "@/types/tenancy";

export async function listManagedAgents(scope: EntityScope) {
  const repository = getAgentControlPlaneRepository();
  const agents = await repository.listAgents(scope);
  const now = new Date();
  const output: ManagedAgentRecord[] = [];
  for (const agent of agents) {
    const latestVersion = getAgentTargetVersion(agent.os);
    const status = calculateAgentStatus({ ...agent, latestVersion }, now);
    const event = await getInsiderRiskRepository().getLatestDeviceTelemetryEvent(scope, agent.deviceId);
    const telemetryState = projectAgentTelemetry(agent, event, now, getAgentControlPlaneConfig().heartbeatOfflineSeconds);
    if (status !== agent.status || telemetryState !== agent.telemetryState || latestVersion !== agent.latestVersion) {
      const next = { ...agent, latestVersion, status, telemetryState, updatedAt: now.toISOString() };
      await repository.updateAgent(next);
      output.push(next);
      if (status === "offline" && agent.status !== "offline") {
        await auditAgentControlPlaneEvent({ ...scope, type: "agent.offline", actorType: "system", targetId: agent.id, correlationId: createAgentControlPlaneId("corr"), outcome: "pending", details: { lastHeartbeatAt: agent.lastHeartbeatAt ?? null } });
      }
    } else output.push(agent);
  }
  return output;
}

function truthStateFor(agent: ManagedAgentRecord): AgentRuntimeTruthState {
  if (agent.status === "offline") return "delayed";
  if (!agent.lastHeartbeatAt || agent.sensorStates.some((sensor) => sensor.state === "not_supported")) return "partial";
  return agent.installationSource === "api" && agent.version.includes("demo") ? "simulated" : "provider_observed";
}

function privacyReceipt(agent: ManagedAgentRecord): AgentPrivacyReceipt {
  return {
    collected: [
      "Agent health metadata",
      "Process identity and trust metadata",
      "Foreground application metadata (process only)",
      "Clipboard activity metadata (change/source/format only)",
      "Data movement and removable-boundary metadata",
      "Network connection/listener metadata",
      "USB device and approval metadata",
      "Typed command and containment status",
    ],
    notCollected: [
      "Keystrokes",
      "Screen content",
      "Window titles",
      "Browser URLs",
      "Clipboard content",
      "Private message content",
      "Raw file content",
      "Packet content",
      "Arbitrary command lines",
    ],
    collectionReason: "Detect policy violations, investigate endpoint evidence, and verify governed response outcomes.",
    retentionClass: "Endpoint operational metadata",
    privacyClassification: "operational",
    truthState: truthStateFor(agent),
    source: "insideer-eye-endpoint-agent",
    integrityState: agent.integrityState,
    queueIntegrityHash: agent.queueIntegrityHash,
    lastIntegrityVerification: agent.lastIntegrityVerifiedAt,
  };
}

export async function revokeAgentCredential(input: { scope: EntityScope; agentId: string; actorId: string; reason: string; correlationId: string }) {
  const repository = getAgentControlPlaneRepository();
  const agent = await repository.getAgent(input.scope, input.agentId);
  if (!agent) throw new AgentControlPlaneError("AGENT_NOT_FOUND", "Agent not found.", 404);
  const revokedAt = new Date().toISOString();
  await repository.revokeCredential(input.scope, input.agentId, revokedAt);
  await auditAgentControlPlaneEvent({ ...input.scope, type: "agent.credential.revoked", actorId: input.actorId, actorType: "user", targetId: input.agentId, correlationId: input.correlationId, outcome: "success", details: { reason: input.reason, revokedAt } });
  return { agentId: input.agentId, revokedAt, credentialState: "revoked" as const };
}

export async function getAgentDetail(scope: EntityScope, agentId: string): Promise<AgentDetail | null> {
  const repository = getAgentControlPlaneRepository();
  const agent = await repository.getAgent(scope, agentId);
  if (!agent) return null;
  const [heartbeats, commands, commandEvents, policy, eventPage] = await Promise.all([
    repository.listHeartbeats(scope, agentId, 40),
    repository.listCommands(scope, agentId, 100),
    repository.listCommandEvents(scope, undefined, agentId),
    repository.getPolicy(scope, agentId),
    getInsiderRiskRepository().listTelemetryEventsForDevice(scope, agent.deviceId, { page: 1, pageSize: 100, eventTypes: [...telemetryEventTypes] }),
  ]);
  if (!policy) return null;
  const events = eventPage.events.filter((event) => event.deviceId === agent.deviceId);
  const age = heartbeatAge(agent, new Date());
  const fresh = age !== undefined && age <= getAgentControlPlaneConfig().heartbeatHealthySeconds;
  return {
    agent: {
      ...agent,
      latestVersion: getAgentTargetVersion(agent.os),
      status: calculateAgentStatus({ ...agent, latestVersion: getAgentTargetVersion(agent.os) }),
      telemetryState: projectAgentTelemetry(agent, await getInsiderRiskRepository().getLatestDeviceTelemetryEvent(scope, agent.deviceId), new Date(), getAgentControlPlaneConfig().heartbeatOfflineSeconds),
    },
    heartbeats,
    events,
    policy,
    commands,
    commandEvents,
    privacyReceipt: privacyReceipt(agent),
    runtime: {
      source: "insideer-eye-endpoint-agent",
      providerMode: repository.providerMode,
      truthState: truthStateFor(agent),
      dataFreshness: fresh ? "current" : "delayed",
      lastObservedAt: agent.lastHeartbeatAt,
      externalServiceConnected: fresh,
      contractVersion: "agent-control-v1",
    },
  };
}

export async function getAgentWorkspace(scope: EntityScope): Promise<AgentManagementWorkspaceData> {
  const repository = getAgentControlPlaneRepository();
  const [agents, enrollments, commands] = await Promise.all([
    listManagedAgents(scope),
    listAgentEnrollments(scope),
    repository.listCommands(scope, undefined, 250),
  ]);
  const config = getAgentControlPlaneConfig();
  // New production enrollments must satisfy the Windows non-demo policy audience check.
  const managedPolicy = process.env.INSIDEER_ENVIRONMENT === "production" ? "policy_managed" : "policy_default";
  const healthy = agents.filter((agent) => agent.status === "healthy").length;
  const attention = agents.filter((agent) => agent.status === "attention").length;
  const offline = agents.filter((agent) => agent.status === "offline").length;
  const outdated = agents.filter((agent) => agent.status === "outdated").length;
  const enrolling = enrollments.filter((enrollment) => ["contract_generated", "awaiting_deployment", "waiting_for_heartbeat"].includes(enrollment.state)).length;
  const policyAcknowledged = agents.filter((agent) => agent.policyState === "acknowledged").length;
  const telemetryCurrent = agents.filter((agent) => agent.telemetryState === "streaming").length;
  const observed = new Date();
  const now = observed.toISOString();
  const connected = agents.filter((agent) => (heartbeatAge(agent, observed) ?? Infinity) <= config.heartbeatHealthySeconds).length;
  const serviceState = !agents.length ? "not_configured" : !connected ? "unavailable" : connected === agents.length ? "connected" : "degraded";
  return {
    ...scope,
    providerMode: "api" as const,
    providerLabel: repository.providerMode,
    externalServiceConnected: connected > 0,
    dataFreshnessKind: "observed" as const,
    activeProviderMode: repository.providerMode,
    environmentLabel: "Native Agent Live",
    summary: {
      ...scope,
      providerMode: "api" as const,
      providerLabel: repository.providerMode,
      externalServiceConnected: connected > 0,
      dataFreshnessKind: "observed" as const,
      installed: agents.length,
      healthy,
      attention,
      offline,
      outdated,
      enrolling,
      coveragePercent: agents.length ? Math.round(100 * connected / agents.length) : 0,
      latestStableVersion: agents.length > 0 && agents.every((agent) => agent.os === "linux")
        ? config.latestLinuxAgentVersion : config.latestAgentVersion,
      latestStableVersions: { windows: config.latestAgentVersion, linux: config.latestLinuxAgentVersion },
      heartbeatFreshnessSeconds: config.heartbeatHealthySeconds,
      policyAcknowledgementPercent: agents.length ? Math.round((policyAcknowledged / agents.length) * 100) : 0,
      telemetryCoveragePercent: agents.length ? Math.round((telemetryCurrent / agents.length) * 100) : 0,
      serviceState,
      calculatedAt: now,
    },
    agents: agents.map((agent) => ({
      ...agent,
      department: agent.departmentName,
      site: agent.siteName,
      heartbeatAgeSeconds: heartbeatAge(agent, observed),
      telemetryLastEventAt: agent.lastEventAt,
      policyName: agent.policyId,
    })),
    enrollments,
    commands,
    releases: [],
    readiness: getAgentBackendReadiness(scope, repository.providerMode),
    enrollment: {
      ...scope,
      monitoringOnly: process.env.AGENT_PILOT_ROSTER !== undefined,
      supportedOs: process.env.AGENT_PILOT_ROSTER !== undefined ? ["windows"] : ["windows", "linux"],
      supportedArchitectures: ["x64"],
      supportedChannels: process.env.AGENT_PILOT_ROSTER !== undefined ? ["preview"] : ["stable", "preview", "extended"],
      policies: process.env.AGENT_PILOT_ROSTER !== undefined ? [{ ...scope, id: "policy_service_health", label: "Service health only" }] : [{ ...scope, id: managedPolicy, label: "Default privacy-first endpoint policy" }],
      departments: process.env.AGENT_PILOT_ROSTER !== undefined ? [{ ...scope, id: "department_pilot", label: "IT monitoring" }] : [{ ...scope, id: "department_security", label: "Security" }, { ...scope, id: "department_finance", label: "Finance" }],
      sites: process.env.AGENT_PILOT_ROSTER !== undefined ? [{ ...scope, id: "site_pilot", label: "Private network" }] : [{ ...scope, id: "site_cairo", label: "Cairo" }, { ...scope, id: "site_remote", label: "Remote" }],
      defaultPolicyId: process.env.AGENT_PILOT_ROSTER !== undefined ? "policy_service_health" : managedPolicy,
      defaultDepartmentId: process.env.AGENT_PILOT_ROSTER !== undefined ? "department_pilot" : "department_security",
      defaultSiteId: process.env.AGENT_PILOT_ROSTER !== undefined ? "site_pilot" : "site_cairo",
      heartbeatTimeoutSeconds: config.heartbeatOfflineSeconds,
      contractExpiryOptions: [15, 30, 60, 240],
      secureStorageNotice: "One-time enrollment tokens and Agent credentials are never stored in browser storage or returned after issuance.",
    },
    service: {
      state: serviceState,
      label: repository.providerMode === "postgres" ? "PostgreSQL Agent Control Plane" : "Native Agent Control Plane",
      contractVersion: "agent-control-v1",
      capabilities: process.env.AGENT_PILOT_ROSTER !== undefined ? ["Enrollment", "Heartbeat", "Service health samples"] : [
        "Enrollment",
        "Heartbeat",
        "Telemetry batch",
        "Policy ETag + hot apply",
        "Privacy-safe session context",
        "Removable transfer correlation",
        "Typed containment commands",
        "Verification",
      ],
      lastObservedAt: agents.map((agent) => agent.lastHeartbeatAt).filter(Boolean).sort().at(-1) ?? now,
    },
  };
}

export function getAgentBackendReadiness(scope: EntityScope = DEFAULT_ENTITY_SCOPE, providerMode = getAgentControlPlaneRepository().providerMode) {
  const config = getAgentControlPlaneConfig();
  const mtlsMode = config.authMode === "mtls-proxy";
  const agentAuthentication = mtlsMode
    ? "Trusted mTLS ingress device identity"
    : "Legacy scoped bearer credential compatibility mode";
  const agentAuthenticationState = mtlsMode
    ? "mTLS-proxy source policy is active. Production trust still requires a qualified ingress that validates client certificates, strips external identity headers, restricts the backend hop, and enforces revocation."
    : "Explicit legacy-bearer compatibility mode is active. There is no automatic fallback from mTLS-proxy to bearer.";
  const authRequired = mtlsMode
    ? ["Qualify CA and mTLS ingress handshake", "Prove identity-header stripping and backend bypass resistance", "Exercise certificate expiry, rotation and revocation"]
    : ["Migrate production deployment to AGENT_AUTH_MODE=mtls-proxy"];

  const ready = [
    ["management-api", "Management API", "/api/agents"],
    ["agent-auth", "Agent authentication", undefined],
    ["enrollment", "Enrollment exchange", "/api/agent/v1/enroll"],
    ["heartbeat", "Heartbeat ingestion", "/api/agent/v1/heartbeat"],
    ["telemetry", "Telemetry batch ingestion", "/api/agent/v1/events/batch"],
    ["policy", "Policy distribution", "/api/agent/v1/policy"],
    ["commands", "Command delivery", "/api/agent/v1/commands"],
    ["verification", "Command result verification", "/api/agent/v1/commands/:id/result"],
  ] as const;
  const items: AgentBackendReadinessItem[] = ready.map(([idValue, area, endpoint]) => ({
    ...scope,
    id: idValue,
    area,
    status: idValue === "agent-auth" && mtlsMode ? "partial" as const : "ready" as const,
    owner: "backend_core" as const,
    contract: "agent-control-v1",
    authentication: idValue === "management-api" ? "Insideer Eye session + RBAC" : agentAuthentication,
    endpoint,
    currentState: idValue === "agent-auth" ? agentAuthenticationState : "Implemented in Backend Core and validated by runtime schemas.",
    requiredBeforeProduction: idValue === "agent-auth" ? authRequired : [] as string[],
  }));
  items.push(
    { ...scope, id: "postgres", area: "PostgreSQL persistence", status: providerMode === "postgres" ? "ready" as const : "partial" as const, owner: "platform" as const, contract: "migration 002", authentication: "Server-side DATABASE_RUNTIME_URL / scheduler role separation", endpoint: undefined, currentState: providerMode === "postgres" ? "PostgreSQL provider configured; failure-injection qualification remains environment-dependent." : "Development-memory provider active; PostgreSQL migration is ready.", requiredBeforeProduction: providerMode === "postgres" ? ["Run PostgreSQL failure-injection qualification in the target runtime"] : ["Configure DATABASE_RUNTIME_URL", "Run npm run db:migrate"] },
    { ...scope, id: "rust-agent", area: `Native Endpoint Agent ${config.latestAgentVersion}`, status: "partial" as const, owner: "agent_team" as const, contract: "agent-control-v1", authentication: agentAuthentication, endpoint: undefined, currentState: `Dashboard protocol compatibility targets Agent ${config.latestAgentVersion}. The external Agent repository owns Windows compilation, packaging, Session Bridge native qualification, signing and updater evidence.`, requiredBeforeProduction: [`Build, code-sign and natively qualify the external Windows Agent ${config.latestAgentVersion} package`] },
    { ...scope, id: "code-signing", area: "Code signing and artifact distribution", status: "external_dependency" as const, owner: "platform" as const, contract: "Signed artifact manifest", authentication: "Code-signing service", endpoint: undefined, currentState: "External production dependency.", requiredBeforeProduction: ["Code-sign binaries", "Publish trusted artifact repository"] },
    { ...scope, id: "mtls", area: "Production device mTLS", status: mtlsMode ? "external_dependency" as const : "blocked" as const, owner: "platform" as const, contract: "agent-control-v1/mtls-proxy-v1", authentication: mtlsMode ? "Qualified mTLS ingress + restricted authenticated backend hop" : "Legacy bearer mode currently selected", endpoint: undefined, currentState: mtlsMode ? "mTLS-proxy is the production source default. Source/unit identity checks are present; real TLS termination, certificate validation, header replacement, restricted backend path, expiry and revocation remain integration evidence." : "Production mTLS is not active because AGENT_AUTH_MODE=legacy-bearer was selected explicitly.", requiredBeforeProduction: authRequired },
  );
  const blockers = [
    "Production code signing and managed artifact distribution remain deployment responsibilities.",
    ...(mtlsMode
      ? ["mTLS ingress/CA handshake, header-stripping, restricted-hop, revocation and bypass qualification have not been executed."]
      : ["Legacy bearer compatibility mode is active; production mTLS migration is required."]),
  ];
  return {
    ...scope,
    providerMode: "api" as const,
    providerLabel: providerMode,
    externalServiceConnected: false,
    dataFreshnessKind: "observed" as const,
    overall: "partial" as const,
    contractVersion: "agent-control-v1",
    apiGatewayReady: true,
    runtimeValidationReady: true,
    auditPreparationReady: true,
    externalAgentServiceConnected: false,
    items,
    blockers,
    nextIntegrationSteps: [
      `Build or use the verified external Native Endpoint Agent ${config.latestAgentVersion} Windows package and install its Windows Service for always-on collection.`,
      "Create a one-time enrollment contract from Agent Fleet.",
      mtlsMode
        ? "Qualify the mTLS ingress path end-to-end, then verify heartbeat, telemetry, policy, commands and fresh remediation verification."
        : "Migrate to AGENT_AUTH_MODE=mtls-proxy before production qualification.",
    ],
    generatedAt: new Date().toISOString(),
  };
}
