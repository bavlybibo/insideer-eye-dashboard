import { endpointActionSupportedOnPlatform } from "@/lib/agents/platform-actions";
import "server-only";

import { endpointExecutionTruth } from "@/domain/truth/execution-outcome";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { commandSigningPosture, signTechnicianAccessGrant } from "@/lib/agents/command-trust";
import { toJsonValue } from "@/lib/json-value";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import type {
  Agent0191OperationalSnapshot,
  AgentIdentity,
  EndpointOperationsAction,
  EndpointOperationsView,
  EvidenceSnapshot,
  FleetPerformanceReport,
  TechnicianAccessView,
  TechnicianCapability,
} from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function uid(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function ingestFleetPerformanceReport(
  identity: AgentIdentity,
  report: FleetPerformanceReport,
  correlationId: string,
) {
  if (report.deviceId !== identity.deviceId)
    throw new AgentControlPlaneError(
      "FLEET_PERFORMANCE_DEVICE_MISMATCH",
      "Performance report device does not match the authenticated Agent.",
      409,
    );
  const observedMs = Date.parse(report.observedAt);
  if (!Number.isFinite(observedMs) || observedMs > Date.now() + 5 * 60_000)
    throw new AgentControlPlaneError(
      "FLEET_PERFORMANCE_TIMESTAMP_INVALID",
      "Performance report timestamp is invalid.",
      422,
    );
  const sql = getPostgresClient();
  const stored = await withRlsScope(sql, identity, async (tx) => {
    const agents = await tx<
      { record: unknown }[]
    >`select record from managed_agents where id=${identity.agentId} limit 1`;
    const capabilities = (agents[0]?.record as { capabilities?: string[] } | undefined)?.capabilities ?? [];
    if (!capabilities.includes("fleet_performance_reporting_v1"))
      throw new AgentControlPlaneError(
        "AGENT_CAPABILITY_REQUIRED",
        "Agent does not advertise fleet_performance_reporting_v1.",
        409,
      );
    const id = uid("AFPR");
    await tx`
      insert into agent_fleet_performance_reports(id,tenant_id,organization_id,environment_id,agent_id,device_id,observed_at,record)
      values(${id},${identity.tenantId},${identity.organizationId},${identity.environmentId},${identity.agentId},${identity.deviceId},${report.observedAt},${tx.json(report)})
      on conflict(tenant_id,agent_id,observed_at) do nothing
    `;
    return { accepted: true, observedAt: report.observedAt, adaptiveMode: report.adaptiveMode };
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "agent.performance.reported",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: identity.agentId,
    correlationId,
    outcome: "success",
    details: { adaptiveMode: report.adaptiveMode, queueUtilizationPercent: report.queueUtilizationPercent },
  });
  return stored;
}

export async function ingestEndpointOperationsReport(
  identity: AgentIdentity,
  report: EndpointOperationsView,
  correlationId: string,
) {
  const observedAt = report.lastRefreshedAt ?? report.deviceHealth.observedAt ?? new Date().toISOString();
  const observedMs = Date.parse(observedAt);
  if (!Number.isFinite(observedMs) || observedMs > Date.now() + 5 * 60_000)
    throw new AgentControlPlaneError(
      "ENDPOINT_OPERATIONS_TIMESTAMP_INVALID",
      "Endpoint-operations report timestamp is invalid.",
      422,
    );
  const sql = getPostgresClient();
  await withRlsScope(sql, identity, async (tx) => {
    const agents = await tx<
      { record: unknown }[]
    >`select record from managed_agents where id=${identity.agentId} limit 1`;
    const capabilities = (agents[0]?.record as { capabilities?: string[] } | undefined)?.capabilities ?? [];
    if (!capabilities.includes("endpoint_operations_v1"))
      throw new AgentControlPlaneError(
        "AGENT_CAPABILITY_REQUIRED",
        "Agent does not advertise endpoint_operations_v1.",
        409,
      );
    await tx`
      insert into agent_endpoint_operations_reports(id,tenant_id,organization_id,environment_id,agent_id,device_id,observed_at,record)
      values(${uid("AEOR")},${identity.tenantId},${identity.organizationId},${identity.environmentId},${identity.agentId},${identity.deviceId},${observedAt},${tx.json(toJsonValue(report))})
      on conflict(tenant_id,agent_id,observed_at) do update set record=excluded.record,received_at=now()
    `;
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "agent.endpoint_operations.reported",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: identity.agentId,
    correlationId,
    outcome: "success",
    details: {
      mode: report.mode,
      deviceHealthScore: report.deviceHealth.score,
      patchState: String(report.patchManagement.state ?? "unknown"),
    },
  });
  return { accepted: true, observedAt };
}

export async function getPendingEndpointOperationsActions(identity: AgentIdentity) {
  const sql = getPostgresClient();
  return withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<{ id: string; record: unknown }[]>`
      select id,record from agent_endpoint_operations_actions
      where agent_id=${identity.agentId}
        and (
          state='pending'
          or (state='delivered' and coalesce(last_delivery_at,delivered_at,created_at) <= now() - interval '45 seconds')
        )
      order by created_at asc limit 25
      for update skip locked
    `;
    for (const row of rows) {
      await tx`update agent_endpoint_operations_actions
        set state='delivered',delivered_at=coalesce(delivered_at,now()),last_delivery_at=now(),delivery_attempts=delivery_attempts+1
        where id=${row.id}`;
    }
    return {
      actions: rows.map((row) => row.record),
      serverTime: new Date().toISOString(),
    };
  });
}

export async function recordEndpointOperationsActionResult(
  identity: AgentIdentity,
  actionId: string,
  result: {
    state: Parameters<typeof endpointExecutionTruth>[0];
    summary: string;
    providerAttested: boolean;
    observedAt: string;
  },
  correlationId: string,
) {
  const observedMs = Date.parse(result.observedAt);
  if (!Number.isFinite(observedMs) || observedMs > Date.now() + 5 * 60_000)
    throw new AgentControlPlaneError(
      "ENDPOINT_OPERATION_RESULT_TIMESTAMP_INVALID",
      "Endpoint-operations result timestamp is invalid.",
      422,
    );
  const sql = getPostgresClient();
  const outcome = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<{ id: string; state: string; record: unknown }[]>`
      select id,state,record from agent_endpoint_operations_actions where id=${actionId} and agent_id=${identity.agentId} limit 1 for update
    `;
    if (!rows[0])
      throw new AgentControlPlaneError(
        "ENDPOINT_OPERATION_ACTION_NOT_FOUND",
        "Endpoint-operations action was not found for this Agent.",
        404,
      );
    const existing = rows[0].record as Record<string, unknown>;
    const truth = endpointExecutionTruth(result.state);
    const providerReportedTerminal = truth.reportedTerminal;
    if (!["delivered", "pending"].includes(rows[0].state)) {
      const sameReceipt =
        (existing.reportedState === result.state || existing.state === result.state) &&
        existing.summary === result.summary &&
        existing.providerAttested === result.providerAttested &&
        existing.observedAt === result.observedAt;
      if (sameReceipt) return { record: existing, idempotent: true as const };
      throw new AgentControlPlaneError(
        "ENDPOINT_OPERATION_ACTION_TERMINAL",
        "Endpoint-operations action already has a different execution receipt.",
        409,
      );
    }
    if (providerReportedTerminal && !result.providerAttested)
      throw new AgentControlPlaneError(
        "PROVIDER_ATTESTATION_REQUIRED",
        "Provider-reported endpoint completion requires provider attestation.",
        409,
      );
    const persistedState = truth.persistedState;
    const next = {
      ...existing,
      state: persistedState,
      reportedState: result.state,
      summary: result.summary,
      providerAttested: result.providerAttested,
      observedAt: result.observedAt,
      executionTruth: truth.executionTruth ?? existing.executionTruth,
      verificationState: truth.verificationState ?? existing.verificationState,
    };
    await tx`update agent_endpoint_operations_actions set state=${persistedState},summary=${result.summary},provider_attested=${result.providerAttested},observed_at=${result.observedAt},record=${tx.json(toJsonValue(next))} where id=${actionId}`;
    return {
      record: next,
      idempotent: false as const,
      audit: {
        persistedState,
        verificationState: truth.verificationState ?? null,
      },
    };
  });
  if (!outcome.idempotent) {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "agent.endpoint_operations.action_result",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: actionId,
      correlationId,
      outcome: endpointExecutionTruth(result.state).auditOutcome,
      details: {
        reportedState: result.state,
        persistedState: outcome.audit.persistedState,
        providerAttested: result.providerAttested,
        verificationState: outcome.audit.verificationState,
      },
    });
  }
  return outcome.record;
}

export async function createEndpointOperationsAction(input: {
  scope: EntityScope;
  actor: SessionUser;
  agentId: string;
  kind: EndpointOperationsAction["kind"];
  action: string;
  target: string;
  reason: string;
  correlationId: string;
}) {
  const allowedSelfHealing = new Set([
    "flush_dns",
    "restart_spooler",
    "restart_windows_audio",
    "restart_explorer",
    "refresh_policy",
  ]);
  const allowedActions: Record<Exclude<EndpointOperationsAction["kind"], "self_heal">, readonly string[]> = {
    patch_scan: ["scan"],
    patch_install: ["install", "install_security"],
    software_install: ["install"],
    software_update: ["update"],
    software_uninstall: ["uninstall"],
  };
  if (
    input.kind === "self_heal"
      ? !allowedSelfHealing.has(input.action)
      : !allowedActions[input.kind].includes(input.action)
  ) {
    throw new AgentControlPlaneError(
      "ENDPOINT_OPERATION_ACTION_NOT_ALLOWED",
      "Endpoint operation is outside the typed Agent 0.19.1 action contract.",
      422,
    );
  }
  const sql = getPostgresClient();
  const action = await withRlsScope(sql, input.scope, async (tx) => {
    const agents = await tx<
      { id: string; device_id: string; record: unknown }[]
    >`select id,device_id,record from managed_agents where id=${input.agentId} limit 1`;
    if (!agents[0]) throw new AgentControlPlaneError("AGENT_NOT_FOUND", "Managed Agent was not found.", 404);
    if(!endpointActionSupportedOnPlatform((agents[0].record as {os?:unknown}).os,input.action))
      throw new AgentControlPlaneError("ENDPOINT_PLATFORM_ACTION_UNSUPPORTED","This operation is not supported by the stored endpoint platform.",422);
    const capabilities = (agents[0].record as { capabilities?: string[] }).capabilities ?? [];
    if (!capabilities.includes("endpoint_operations_v1"))
      throw new AgentControlPlaneError(
        "AGENT_CAPABILITY_REQUIRED",
        "Agent does not advertise endpoint_operations_v1.",
        409,
      );
    const requiredCapability =
      input.kind === "self_heal"
        ? "typed_self_healing_v1"
        : input.kind.startsWith("patch_")
          ? "patch_provider_contract_v1"
          : "software_provider_contract_v1";
    if (!capabilities.includes(requiredCapability))
      throw new AgentControlPlaneError(
        "AGENT_CAPABILITY_REQUIRED",
        `Agent does not advertise ${requiredCapability}.`,
        409,
      );
    const createdAt = new Date().toISOString();
    const next: EndpointOperationsAction = {
      ...input.scope,
      actionId: uid("EOA"),
      agentId: input.agentId,
      kind: input.kind,
      action: input.action,
      target: input.target,
      reason: input.reason,
      actor: input.actor.name,
      provider: input.kind === "self_heal" ? "agent_typed_maintenance" : "provider_required",
      state: "queued",
      createdAt,
      requestedAt: createdAt,
      requiresProviderAttestation: true,
    };
    await tx`insert into agent_endpoint_operations_actions(id,tenant_id,organization_id,environment_id,agent_id,device_id,kind,action,target,reason,actor,provider,state,record,created_at) values(${next.actionId},${input.scope.tenantId},${input.scope.organizationId},${input.scope.environmentId},${input.agentId},${agents[0].device_id},${input.kind},${input.action},${input.target},${input.reason},${input.actor.name},${next.provider},'pending',${tx.json(next)},${createdAt})`;
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "agent.endpoint_operations.action_created",
    actorId: input.actor.id,
    actorType: "user",
    targetId: action.actionId,
    correlationId: input.correlationId,
    outcome: "pending",
    details: { agentId: input.agentId, kind: input.kind, action: input.action, target: input.target },
  });
  return action;
}

export async function storeEvidenceSnapshot(input: {
  identity: AgentIdentity;
  bytes: Uint8Array;
  metadata: Omit<EvidenceSnapshot, keyof EntityScope | "agentId" | "deviceId" | "sizeBytes" | "storedAt">;
  correlationId: string;
}) {
  if (input.bytes.byteLength < 1 || input.bytes.byteLength > 4 * 1024 * 1024)
    throw new Error("Evidence snapshot must be between 1 byte and 4 MiB.");
  const digest = sha256(input.bytes);
  if (digest !== input.metadata.sha256.toLowerCase())
    throw new Error("Evidence snapshot SHA-256 does not match the authenticated metadata.");
  if (!["high", "critical"].includes(input.metadata.triggerSeverity))
    throw new Error("Only High/Critical policy-triggered evidence snapshots are accepted.");
  if (!/^EVD[-_][A-Za-z0-9._:-]{3,180}$/.test(input.metadata.evidenceId))
    throw new AgentControlPlaneError(
      "EVIDENCE_ID_INVALID",
      "Evidence ID is outside the Agent 0.19.1 evidence contract.",
      422,
    );
  if (
    !Number.isInteger(input.metadata.offsetSeconds) ||
    input.metadata.offsetSeconds < 0 ||
    input.metadata.offsetSeconds > 30
  )
    throw new AgentControlPlaneError(
      "EVIDENCE_OFFSET_INVALID",
      "Evidence capture offset must be between 0 and 30 seconds.",
      422,
    );
  const capturedAt = new Date(input.metadata.capturedAt).getTime();
  const retentionUntil = new Date(input.metadata.retentionUntil).getTime();
  if (!Number.isFinite(capturedAt) || capturedAt > Date.now() + 5 * 60_000)
    throw new AgentControlPlaneError(
      "EVIDENCE_CAPTURE_TIMESTAMP_INVALID",
      "Evidence capture timestamp is invalid.",
      422,
    );
  if (
    !Number.isFinite(retentionUntil) ||
    retentionUntil <= Date.now() ||
    retentionUntil <= capturedAt ||
    retentionUntil - capturedAt > 365 * 86_400_000
  )
    throw new AgentControlPlaneError("EVIDENCE_RETENTION_INVALID", "Evidence retention deadline is invalid.", 422);
  const storedAt = new Date().toISOString();
  const snapshot: EvidenceSnapshot = {
    ...input.identity,
    ...input.metadata,
    sha256: digest,
    sizeBytes: input.bytes.byteLength,
    storedAt,
  };
  const sql = getPostgresClient();
  const result = await withRlsScope(sql, input.identity, async (tx) => {
    const agents = await tx<
      { record: unknown }[]
    >`select record from managed_agents where id=${input.identity.agentId} limit 1`;
    const capabilities = (agents[0]?.record as { capabilities?: string[] } | undefined)?.capabilities ?? [];
    if (!capabilities.includes("policy_triggered_evidence_snapshots"))
      throw new AgentControlPlaneError(
        "AGENT_CAPABILITY_REQUIRED",
        "Agent does not advertise policy_triggered_evidence_snapshots.",
        409,
      );
    await tx`delete from agent_evidence_snapshots where retention_until < now()`;
    const existing = await tx<
      { sha256: string; retention_until: string; stored_at: string }[]
    >`select sha256,retention_until,stored_at from agent_evidence_snapshots where evidence_id=${snapshot.evidenceId} limit 1`;
    if (existing[0]) {
      if (existing[0].sha256 !== digest) throw new Error("Evidence ID already exists with a different digest.");
      return {
        evidenceId: snapshot.evidenceId,
        accepted: true,
        storedAt: new Date(existing[0].stored_at).toISOString(),
        retentionUntil: new Date(existing[0].retention_until).toISOString(),
        sha256: digest,
      };
    }
    await tx`
      insert into agent_evidence_snapshots(
        evidence_id,tenant_id,organization_id,environment_id,agent_id,device_id,alert_id,
        source_event_id,causality_id,rule_id,trigger_severity,risk_score,captured_at,offset_seconds,
        width,height,display_count,sha256,size_bytes,retention_until,privacy_state,foreground_process,
        transport,image_bytes,stored_at
      ) values (
        ${snapshot.evidenceId},${snapshot.tenantId},${snapshot.organizationId},${snapshot.environmentId},
        ${snapshot.agentId},${snapshot.deviceId},${snapshot.alertId},${snapshot.sourceEventId ?? null},
        ${snapshot.causalityId ?? null},${snapshot.ruleId},${snapshot.triggerSeverity},${snapshot.riskScore},
        ${snapshot.capturedAt},${snapshot.offsetSeconds},${snapshot.width},${snapshot.height},
        ${snapshot.displayCount},${snapshot.sha256},${snapshot.sizeBytes},${snapshot.retentionUntil},
        ${snapshot.privacyState},${snapshot.foregroundProcess ?? null},${snapshot.transport},
        ${Buffer.from(input.bytes)},${storedAt}
      )
    `;
    return {
      evidenceId: snapshot.evidenceId,
      accepted: true,
      storedAt,
      retentionUntil: snapshot.retentionUntil,
      sha256: digest,
    };
  });
  await auditAgentControlPlaneEvent({
    ...input.identity,
    type: "agent.evidence_snapshot.ingested",
    actorId: input.identity.agentId,
    actorType: "collector",
    targetId: snapshot.evidenceId,
    correlationId: input.correlationId,
    outcome: "success",
    details: {
      alertId: snapshot.alertId,
      severity: snapshot.triggerSeverity,
      sizeBytes: snapshot.sizeBytes,
      contentLogged: false,
      continuousRecording: false,
    },
  });
  return result;
}

export async function createTechnicianChallenge(
  identity: AgentIdentity,
  request: { deviceId: string; requestedAt: string; reason: string; requestedCapabilities: TechnicianCapability[] },
  correlationId: string,
) {
  if (request.deviceId !== identity.deviceId)
    throw new AgentControlPlaneError(
      "TECHNICIAN_ACCESS_DEVICE_SCOPE_MISMATCH",
      "Technician challenge device does not match the authenticated Agent.",
      409,
    );
  const now = Date.now();
  if (Math.abs(new Date(request.requestedAt).getTime() - now) > 10 * 60_000)
    throw new AgentControlPlaneError(
      "TECHNICIAN_ACCESS_REQUEST_TIME_INVALID",
      "Technician challenge request time is outside the accepted window.",
      422,
    );
  const challengeId = `TAC-${randomBytes(4).toString("hex")}`;
  const challengeCode = String(randomInt(100000, 1000000));
  const expiresAt = new Date(now + 5 * 60_000).toISOString();
  const view: TechnicianAccessView = {
    ...identity,
    state: "challenge_pending",
    provider: "organization_jit_required",
    challengeId,
    challengeCode,
    challengeExpiresAt: expiresAt,
    requestedCapabilities: request.requestedCapabilities,
    capabilities: [],
    idleTimeoutSeconds: 600,
    scopeDeviceId: identity.deviceId,
    scopeDescription: "This device only",
    reason: request.reason,
    auditEntries: [
      {
        id: uid("TA"),
        eventType: "challenge_created",
        actor: "Endpoint Employee Companion",
        observedAt: request.requestedAt,
        summary: "JIT technician challenge created for this device.",
      },
    ],
  };
  const sql = getPostgresClient();
  await withRlsScope(sql, identity, async (tx) => {
    await tx`insert into agent_technician_access(challenge_id,tenant_id,organization_id,environment_id,agent_id,device_id,state,requested_at,challenge_expires_at,record,updated_at) values(${challengeId},${identity.tenantId},${identity.organizationId},${identity.environmentId},${identity.agentId},${identity.deviceId},'challenge_pending',${request.requestedAt},${expiresAt},${tx.json(view)},now())`;
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "technician_access.challenge_created",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: challengeId,
    correlationId,
    outcome: "pending",
    details: { requestedCapabilities: request.requestedCapabilities, reason: request.reason },
  });
  return view;
}

export async function getTechnicianAccess(identity: AgentIdentity) {
  const sql = getPostgresClient();
  return withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<
      {
        challenge_id: string;
        state: string;
        expires_at: string | null;
        challenge_expires_at: string | null;
        record: unknown;
      }[]
    >`select challenge_id,state,expires_at,challenge_expires_at,record from agent_technician_access where agent_id=${identity.agentId} order by updated_at desc limit 1 for update`;
    if (!rows[0])
      return {
        ...identity,
        state: "locked",
        provider: "organization_jit_required",
        requestedCapabilities: [],
        capabilities: [],
        idleTimeoutSeconds: 600,
        scopeDeviceId: identity.deviceId,
        scopeDescription: "This device only",
        auditEntries: [],
      } satisfies TechnicianAccessView;
    const current = rows[0].record as TechnicianAccessView;
    const expiry = rows[0].state === "authorized" ? rows[0].expires_at : rows[0].challenge_expires_at;
    if (
      expiry &&
      new Date(expiry).getTime() <= Date.now() &&
      ["authorized", "challenge_pending"].includes(rows[0].state)
    ) {
      const state = rows[0].state === "authorized" ? "expired" : "failed";
      const next = { ...current, state, capabilities: [], trust: undefined } as TechnicianAccessView;
      await tx`update agent_technician_access set state=${state},record=${tx.json(next)},updated_at=now() where challenge_id=${rows[0].challenge_id}`;
      return next;
    }
    return current;
  });
}

export async function approveTechnicianAccess(input: {
  scope: EntityScope;
  actor: SessionUser;
  agentId: string;
  challengeId: string;
  challengeCode: string;
  capabilities: TechnicianCapability[];
  durationMinutes: number;
  reason: string;
  correlationId: string;
}) {
  if (!commandSigningPosture().configured)
    throw new AgentControlPlaneError(
      "TECHNICIAN_ACCESS_SIGNING_REQUIRED",
      "Agent 0.19.1 technician access requires the configured Ed25519 command trust root; unsigned grants are not authorized.",
      503,
    );
  const sql = getPostgresClient();
  const outcome = await withRlsScope(sql, input.scope, async (tx) => {
    const rows = await tx<
      { state: string; challenge_expires_at: string | null; failed_code_attempts: number; record: unknown }[]
    >`select state,challenge_expires_at,failed_code_attempts,record from agent_technician_access where challenge_id=${input.challengeId} and agent_id=${input.agentId} limit 1 for update`;
    if (!rows[0])
      throw new AgentControlPlaneError(
        "TECHNICIAN_ACCESS_CHALLENGE_NOT_FOUND",
        "Technician challenge was not found.",
        404,
      );
    if (rows[0].state !== "challenge_pending")
      throw new AgentControlPlaneError(
        "TECHNICIAN_ACCESS_CHALLENGE_NOT_PENDING",
        "Technician challenge is not pending.",
        409,
      );
    if (!rows[0].challenge_expires_at || new Date(rows[0].challenge_expires_at).getTime() <= Date.now())
      throw new AgentControlPlaneError("TECHNICIAN_ACCESS_CHALLENGE_EXPIRED", "Technician challenge expired.", 409);
    const current = rows[0].record as TechnicianAccessView;
    if (!current.challengeCode || current.challengeCode !== input.challengeCode) {
      const failedAttempts = Math.min(5, rows[0].failed_code_attempts + 1);
      const locked = failedAttempts >= 5;
      const failedRecord: TechnicianAccessView = locked
        ? {
            ...current,
            state: "failed",
            capabilities: [],
            challengeCode: undefined,
            challengeExpiresAt: undefined,
            trust: undefined,
          }
        : current;
      await tx`update agent_technician_access set failed_code_attempts=${failedAttempts},state=${locked ? "failed" : "challenge_pending"},record=${tx.json(failedRecord)},updated_at=now() where challenge_id=${input.challengeId}`;
      return { kind: "invalid_code" as const, locked, failedAttempts };
    }
    const requested = new Set(current.requestedCapabilities);
    if (input.capabilities.some((capability) => !requested.has(capability)))
      throw new AgentControlPlaneError(
        "TECHNICIAN_ACCESS_SCOPE_ESCALATION",
        "Technician grant cannot exceed the capabilities requested by the endpoint.",
        409,
      );
    const grantedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + input.durationMinutes * 60_000).toISOString();
    const sessionId = `TAS-${randomBytes(4).toString("hex")}`;
    let view: TechnicianAccessView = {
      ...current,
      state: "authorized",
      provider: "insideer_eye_jit",
      sessionId,
      technician: {
        technicianId: input.actor.id,
        displayName: input.actor.name,
        role: input.actor.roleLabel,
        team: input.actor.department || "IT",
        identityVerified: true,
        authenticationProvider: "insideer_eye_session",
        assurance: "authenticated_rbac_session",
      },
      capabilities: input.capabilities,
      challengeCode: undefined,
      challengeExpiresAt: undefined,
      grantedAt,
      expiresAt,
      lastActivityAt: grantedAt,
      reason: input.reason,
      auditEntries: [
        ...current.auditEntries,
        {
          id: uid("TA"),
          eventType: "grant_authorized",
          actor: input.actor.name,
          observedAt: grantedAt,
          summary: `JIT technician access authorized for ${input.durationMinutes} minutes with ${input.capabilities.length} scoped capabilities.`,
        },
      ],
    };
    view = signTechnicianAccessGrant(view);
    await tx`update agent_technician_access set state='authorized',failed_code_attempts=0,session_id=${sessionId},granted_at=${grantedAt},expires_at=${expiresAt},record=${tx.json(view)},updated_at=now() where challenge_id=${input.challengeId}`;
    return { kind: "authorized" as const, view, expiresAt };
  });
  if (outcome.kind === "invalid_code") {
    await auditAgentControlPlaneEvent({
      ...input.scope,
      type: "technician_access.challenge_code_rejected",
      actorId: input.actor.id,
      actorType: "user",
      targetId: input.challengeId,
      correlationId: input.correlationId,
      outcome: "failure",
      details: { agentId: input.agentId, failedAttempts: outcome.failedAttempts, challengeLocked: outcome.locked },
    });
    if (outcome.locked)
      throw new AgentControlPlaneError(
        "TECHNICIAN_ACCESS_CHALLENGE_LOCKED",
        "Technician challenge was locked after repeated invalid authorization codes.",
        423,
      );
    throw new AgentControlPlaneError(
      "TECHNICIAN_ACCESS_CHALLENGE_CODE_INVALID",
      "Technician authorization code is invalid.",
      403,
    );
  }
  const next = outcome.view;
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "technician_access.authorized",
    actorId: input.actor.id,
    actorType: "user",
    targetId: input.challengeId,
    correlationId: input.correlationId,
    outcome: "success",
    details: {
      agentId: input.agentId,
      capabilities: input.capabilities,
      expiresAt: outcome.expiresAt,
      signed: Boolean(next.trust),
    },
  });
  return next;
}

export async function endTechnicianAccess(
  identity: AgentIdentity,
  sessionId: string,
  observedAt: string,
  correlationId: string,
) {
  const observedMs = Date.parse(observedAt);
  const serverMs = Date.now();
  if (!Number.isFinite(observedMs) || Math.abs(observedMs - serverMs) > 10 * 60_000)
    throw new AgentControlPlaneError(
      "TECHNICIAN_ACCESS_END_TIME_INVALID",
      "Technician access end time is outside the accepted clock-skew window.",
      422,
    );
  const serverObservedAt = new Date(serverMs).toISOString();
  const sql = getPostgresClient();
  const outcome = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<
      { challenge_id: string; state: string; record: unknown }[]
    >`select challenge_id,state,record from agent_technician_access where agent_id=${identity.agentId} and session_id=${sessionId} order by updated_at desc limit 1 for update`;
    if (!rows[0])
      throw new AgentControlPlaneError(
        "TECHNICIAN_ACCESS_SESSION_NOT_FOUND",
        "Technician access session was not found.",
        404,
      );
    const current = rows[0].record as TechnicianAccessView;
    if (rows[0].state === "revoked") return { record: current, idempotent: true };
    const record: TechnicianAccessView = {
      ...current,
      state: "revoked",
      capabilities: [],
      trust: undefined,
      expiresAt: serverObservedAt,
      lastActivityAt: serverObservedAt,
      auditEntries: [
        ...current.auditEntries,
        {
          id: uid("TA"),
          eventType: "session_ended",
          actor: "Endpoint Employee Companion",
          observedAt: serverObservedAt,
          summary: "Local technician access ended on the endpoint.",
        },
      ],
    };
    await tx`update agent_technician_access set state='revoked',ended_at=${serverObservedAt},record=${tx.json(record)},updated_at=now() where challenge_id=${rows[0].challenge_id}`;
    return { record, idempotent: false };
  });
  if (!outcome.idempotent) {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "technician_access.ended",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: sessionId,
      correlationId,
      outcome: "success",
      details: { agentObservedAt: observedAt, serverObservedAt },
    });
  }
  return outcome.record;
}

export async function getAgent0191OperationalSnapshot(
  scope: EntityScope,
  agentId: string,
): Promise<Agent0191OperationalSnapshot> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const [perf, ops, evidence, tech] = await Promise.all([
      tx<
        { record: unknown }[]
      >`select record from agent_fleet_performance_reports where agent_id=${agentId} order by observed_at desc limit 1`,
      tx<
        { record: unknown }[]
      >`select record from agent_endpoint_operations_reports where agent_id=${agentId} order by observed_at desc limit 1`,
      tx<
        {
          evidence_id: string;
          alert_id: string;
          source_event_id: string | null;
          causality_id: string | null;
          rule_id: string;
          trigger_severity: "high" | "critical";
          risk_score: number;
          captured_at: string;
          offset_seconds: number;
          width: number;
          height: number;
          display_count: number;
          sha256: string;
          size_bytes: number;
          retention_until: string;
          privacy_state: string;
          foreground_process: string | null;
          stored_at: string;
          device_id: string;
        }[]
      >`select evidence_id,alert_id,source_event_id,causality_id,rule_id,trigger_severity,risk_score,captured_at,offset_seconds,width,height,display_count,sha256,size_bytes,retention_until,privacy_state,foreground_process,stored_at,device_id from agent_evidence_snapshots where agent_id=${agentId} and retention_until > now() order by captured_at desc limit 12`,
      tx<
        { record: unknown }[]
      >`select record from agent_technician_access where agent_id=${agentId} order by updated_at desc limit 1`,
    ]);
    return {
      fleetPerformance: perf[0]?.record as FleetPerformanceReport | undefined,
      endpointOperations: ops[0]?.record as EndpointOperationsView | undefined,
      evidenceSnapshots: evidence.map((row) => ({
        ...scope,
        evidenceId: row.evidence_id,
        agentId,
        deviceId: row.device_id,
        alertId: row.alert_id,
        sourceEventId: row.source_event_id ?? undefined,
        causalityId: row.causality_id ?? undefined,
        ruleId: row.rule_id,
        triggerSeverity: row.trigger_severity,
        riskScore: row.risk_score,
        capturedAt: new Date(row.captured_at).toISOString(),
        offsetSeconds: row.offset_seconds,
        width: row.width,
        height: row.height,
        displayCount: row.display_count,
        sha256: row.sha256,
        sizeBytes: row.size_bytes,
        retentionUntil: new Date(row.retention_until).toISOString(),
        privacyState: row.privacy_state,
        foregroundProcess: row.foreground_process ?? undefined,
        transport: "jpeg-evidence-v1" as const,
        storedAt: new Date(row.stored_at).toISOString(),
      })),
      technicianAccess: tech[0]?.record
        ? { ...(tech[0].record as TechnicianAccessView), challengeCode: undefined }
        : undefined,
    };
  });
}

export async function getEvidenceSnapshotImage(scope: EntityScope, evidenceId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { image_bytes: Buffer; sha256: string; captured_at: string }[]
    >`select image_bytes,sha256,captured_at from agent_evidence_snapshots where evidence_id=${evidenceId} and retention_until > now() limit 1`;
    return rows[0] ?? null;
  });
}
