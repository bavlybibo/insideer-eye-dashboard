import type { Sql } from "postgres";

import { RepositoryError } from "@/repositories/repository-error";
import { readRecord } from "@/repositories/postgres-agent/record";
import type {
  AgentPolicyDocument,
  ManagedAgentRecord,
  StoredAgentHeartbeat,
} from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export async function getAgent(sql: Sql, scope: EntityScope, agentId: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from managed_agents
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and id = ${agentId}
    limit 1
  `;
  return readRecord<ManagedAgentRecord>(rows[0]);
}

export async function getAgentById(sql: Sql, agentId: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from managed_agents where id = ${agentId} limit 1
  `;
  return readRecord<ManagedAgentRecord>(rows[0]);
}

export async function getAgentByDeviceId(sql: Sql, scope: EntityScope, deviceId: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from managed_agents
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and device_id = ${deviceId}
    limit 1
  `;
  return readRecord<ManagedAgentRecord>(rows[0]);
}

export async function listAgents(sql: Sql, scope: EntityScope, limit = 250) {
  const rows = await sql<{ record: unknown }[]>`
    select record from managed_agents
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
    order by updated_at desc
    limit ${limit}
  `;
  return rows.map((row) => row.record as ManagedAgentRecord);
}

export async function updateAgent(sql: Sql, agent: ManagedAgentRecord) {
  const rows = await sql<{ record: unknown }[]>`
    update managed_agents
    set version = ${agent.version}, latest_version = ${agent.latestVersion}, status = ${agent.status},
        health_score = ${agent.healthScore}, last_heartbeat_at = ${agent.lastHeartbeatAt ?? null},
        last_event_at = ${agent.lastEventAt ?? null}, policy_id = ${agent.policyId},
        policy_version = ${agent.policyVersion}, policy_state = ${agent.policyState},
        telemetry_state = ${agent.telemetryState}, queued_telemetry_events = ${agent.queuedTelemetryEvents},
        capabilities = ${sql.json(agent.capabilities)}, sensor_states = ${sql.json(agent.sensorStates)},
        integrity_state = ${agent.integrityState}, last_error = ${agent.lastError ?? null},
        record = ${sql.json(agent)}, updated_at = ${agent.updatedAt}
    where tenant_id = ${agent.tenantId}
      and organization_id = ${agent.organizationId}
      and environment_id = ${agent.environmentId}
      and id = ${agent.id}
    returning record
  `;
  const updated = readRecord<ManagedAgentRecord>(rows[0]);
  if (!updated) {
    throw new RepositoryError("REQUEST_ALREADY_EXISTS", "Agent not found.");
  }
  return updated;
}

export {
  findCredentialByKeyId,
  getLatestCredentialForAgent,
  revokeCredential,
  updateCredentialUsage,
} from "@/repositories/postgres-agent/credential-store";

export async function insertHeartbeat(sql: Sql, heartbeat: StoredAgentHeartbeat) {
  const rows = await sql<{ record: unknown }[]>`
    insert into agent_heartbeats (
      id, agent_id, tenant_id, organization_id, environment_id, observed_at,
      received_at, agent_version, uptime_seconds, agent_cpu_percent, agent_memory_bytes,
      queue_depth, policy_id, policy_version, policy_state, telemetry_last_event_at,
      clock_skew_seconds, self_integrity_state, queue_integrity_hash, restart_count,
      sensor_states, last_error, record
    ) values (
      ${heartbeat.id}, ${heartbeat.agentId}, ${heartbeat.tenantId}, ${heartbeat.organizationId},
      ${heartbeat.environmentId}, ${heartbeat.observedAt}, ${heartbeat.receivedAt},
      ${heartbeat.agent.version}, ${heartbeat.agent.uptimeSeconds},
      ${heartbeat.resources.cpuPercent}, ${heartbeat.resources.memoryBytes},
      ${heartbeat.telemetry.queueDepth}, ${heartbeat.policy.id}, ${heartbeat.policy.version},
      ${heartbeat.policy.state}, ${heartbeat.telemetry.lastEventAt ?? null},
      ${heartbeat.clock.skewSeconds}, ${heartbeat.integrity.state},
      ${heartbeat.integrity.queueHeadHash ?? null}, ${heartbeat.agent.restartCount},
      ${sql.json(heartbeat.sensors)}, ${heartbeat.lastError ?? null},
      ${sql.json(heartbeat)}
    )
    on conflict (tenant_id, agent_id, id) do nothing
    returning record
  `;

  if (rows[0]) {
    return { created: true, heartbeat: rows[0].record as StoredAgentHeartbeat };
  }

  const existing = await sql<{ record: unknown }[]>`
    select record from agent_heartbeats
    where tenant_id = ${heartbeat.tenantId} and agent_id = ${heartbeat.agentId} and id = ${heartbeat.id}
    limit 1
  `;
  return {
    created: false,
    heartbeat: (existing[0]?.record ?? heartbeat) as StoredAgentHeartbeat,
  };
}

export async function listHeartbeats(
  sql: Sql,
  scope: EntityScope,
  agentId: string,
  limit = 50,
) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_heartbeats
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and agent_id = ${agentId}
    order by received_at desc
    limit ${limit}
  `;
  return rows.map((row) => row.record as StoredAgentHeartbeat);
}

export async function getPolicy(
  sql: Sql,
  scope: EntityScope,
  agentId: string,
): Promise<AgentPolicyDocument | null> {
  const agent = await getAgent(sql, scope, agentId);
  if (!agent) return null;

  const overrideRows = await sql<{
    version: number; risk: unknown; capabilities: unknown; privacy: unknown;
    performance: unknown; ai_governance: unknown; sensitive_data_guard: unknown; endpoint_operations: unknown;
    device_controls: unknown; dashboard_controls: unknown;
  }[]>`
    select version, risk, capabilities, privacy, performance, ai_governance, sensitive_data_guard, endpoint_operations, device_controls, dashboard_controls
    from agent_policy_overrides
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and policy_id = ${agent.policyId}
    limit 1
  `;
  const pilot = process.env.AGENT_PILOT_ROSTER !== undefined;
  const override = pilot ? undefined : overrideRows[0];
  const version = override ? String(override.version) : agent.policyVersion;
  const risk: AgentPolicyDocument["risk"] = {
    ruleProfile: "balanced",
    minimumAlertScore: 20,
    enableExplainability: true,
    ruleOverrides: {},
    ruleModes: {},
    allowBlockMode: false,
    ...((override?.risk ?? {}) as Partial<AgentPolicyDocument["risk"]>),
  };
  const defaultCapabilities: AgentPolicyDocument["capabilities"] = {
    health: agent.capabilities.includes("health"),
    processActivity: agent.capabilities.includes("process_activity"),
    dataMovement: agent.capabilities.includes("data_movement"),
    networkAttribution: agent.capabilities.includes("network_attribution"),
    registryActivity: agent.capabilities.includes("registry_activity"),
    usbPortMonitoring: agent.capabilities.includes("usb_port_monitoring"),
    foregroundActivity: agent.capabilities.includes("foreground_activity"),
    clipboardActivity: agent.capabilities.includes("clipboard_activity"),
    removableTransferCorrelation: agent.capabilities.includes("removable_transfer_correlation"),
    sessionPresence: agent.capabilities.includes("session_presence"),
    safeCommands: agent.capabilities.includes("safe_commands"),
  };
  const capabilities = { ...defaultCapabilities, ...((override?.capabilities ?? {}) as Partial<AgentPolicyDocument["capabilities"]>) };
  const privacy = {
    collectRawFileContent: false,
    collectScreenContent: false,
    collectKeystrokes: false,
    collectClipboardContent: false,
    collectMessageContent: false,
    hashFilePaths: true,
    hashUsbSerials: true,
    collectClipboardMetadata: true,
    collectForegroundApplicationName: true,
    ...((override?.privacy ?? {}) as Partial<AgentPolicyDocument["privacy"]>),
  } as AgentPolicyDocument["privacy"];
  privacy.collectRawFileContent = false;
  privacy.collectScreenContent = false;
  privacy.collectKeystrokes = false;
  privacy.collectClipboardContent = false;
  privacy.collectMessageContent = false;
  const deviceControls: AgentPolicyDocument["deviceControls"] = {
    approvedUsbDeviceHashes: [],
    observeUnknownUsbStorage: true,
    allowRemovableReadOnly: false,
    allowPerDeviceUsbControl: false,
    blockUnknownUsbStorage: false,
    ...((override?.device_controls ?? {}) as Partial<AgentPolicyDocument["deviceControls"]>),
  };
  const performance: AgentPolicyDocument["performance"] = {
    normalMode: true,
    allowBurstMode: true,
    burstModeMaximumSeconds: 60,
    adaptiveSensorControl: agent.capabilities.includes("adaptive_sensor_control_v1"),
    normalLowPriorityDivisor: 1,
    incidentLowPriorityDivisor: 2,
    conserveLowPriorityDivisor: 4,
    recoveryLowPriorityDivisor: 2,
    highPriorityLatencyTargetMs: 1000,
    ...((override?.performance ?? {}) as Partial<AgentPolicyDocument["performance"]>),
  };
  const aiGovernance: AgentPolicyDocument["aiGovernance"] = {
    enabled: false,
    discoveryEnabled: false,
    defaultAction: "audit",
    appPolicies: {},
    webBlockProvider: "provider_required",
    collectPromptContent: false,
    collectUrlPath: false,
    collectPageContent: false,
    collectBrowserHistory: false,
    ...((override?.ai_governance ?? {}) as Partial<AgentPolicyDocument["aiGovernance"]>),
  };
  aiGovernance.collectPromptContent = false;
  aiGovernance.collectUrlPath = false;
  aiGovernance.collectPageContent = false;
  aiGovernance.collectBrowserHistory = false;
  const sensitiveDataGuard: AgentPolicyDocument["sensitiveDataGuard"] = {
    enabled: true,
    defaultAction: "audit",
    classificationActions: { public: "allow", internal: "audit", confidential: "warn", restricted: "warn" },
    activityActions: { upload: "warn", paste: "warn", drag_drop: "warn", removable_copy: "audit", email_attachment: "audit" },
    enforcementProvider: "provider_required",
    collectRawContent: false,
    collectClipboardContent: false,
    collectEmailBody: false,
    collectSubjectText: false,
    collectFullUrls: false,
    ...((override?.sensitive_data_guard ?? {}) as Partial<AgentPolicyDocument["sensitiveDataGuard"]>),
  };
  sensitiveDataGuard.collectRawContent = false;
  sensitiveDataGuard.collectClipboardContent = false;
  sensitiveDataGuard.collectEmailBody = false;
  sensitiveDataGuard.collectSubjectText = false;
  sensitiveDataGuard.collectFullUrls = false;
  const endpointOperations: AgentPolicyDocument["endpointOperations"] = {
    enabled: agent.capabilities.includes("endpoint_operations_v1"),
    mode: "observe",
    patchRing: "observe",
    patchProvider: "provider_required",
    softwareProvider: "provider_required",
    autoInstallSecurityUpdates: false,
    autoInstallThirdPartyUpdates: false,
    autoReboot: false,
    requiredSoftwareIds: [],
    prohibitedSoftwareIds: [],
    allowSoftwareInstall: false,
    allowSoftwareUpdate: false,
    allowSoftwareUninstall: false,
    selfHealingAutomaticActions: false,
    selfHealingRules: { dns_resolution_failure: true, print_spooler_unhealthy: true, windows_audio_unhealthy: true },
    ...((override?.endpoint_operations ?? {}) as Partial<AgentPolicyDocument["endpointOperations"]>),
  };
  // Agent 0.19.1 intentionally normalizes unknown Endpoint Operations modes/rings to observe.
  // Do that at the server boundary too so stale pre-0.19 overrides never emit an ambiguous contract.
  endpointOperations.mode = endpointOperations.mode === "manage" ? "manage" : "observe";
  endpointOperations.patchRing = (["pilot", "early", "broad", "manual"] as const).includes(endpointOperations.patchRing as "pilot" | "early" | "broad" | "manual")
    ? endpointOperations.patchRing
    : "observe";
  if (endpointOperations.mode !== "manage") {
    endpointOperations.autoReboot = false;
    endpointOperations.selfHealingAutomaticActions = false;
  }
  performance.normalLowPriorityDivisor = Math.min(16, Math.max(1, Math.trunc(performance.normalLowPriorityDivisor)));
  performance.incidentLowPriorityDivisor = Math.min(16, Math.max(1, Math.trunc(performance.incidentLowPriorityDivisor)));
  performance.conserveLowPriorityDivisor = Math.min(16, Math.max(1, Math.trunc(performance.conserveLowPriorityDivisor)));
  performance.recoveryLowPriorityDivisor = Math.min(16, Math.max(1, Math.trunc(performance.recoveryLowPriorityDivisor)));
  performance.highPriorityLatencyTargetMs = Math.min(10_000, Math.max(100, Math.trunc(performance.highPriorityLatencyTargetMs)));

  const dashboardControls: AgentPolicyDocument["dashboardControls"] = {
    allowCollectSnapshot: true,
    allowRefreshPolicy: true,
    allowFlushEventQueue: true,
    allowRestartAgent: true,
    allowRunConnectionTest: true,
    allowTerminateProcess: false,
    allowLockWorkstation: false,
    allowRestrictUsbStorage: false,
    allowRestoreUsbStorage: false,
    allowIsolateNetwork: false,
    allowReleaseNetwork: false,
    allowTerminateProcessTree: false,
    allowQuarantineFile: false,
    allowRestoreQuarantinedFile: false,
    allowBlockFileHash: false,
    allowUnblockFileHash: false,
    allowIsolateProgramNetwork: false,
    allowReleaseProgramNetwork: false,
    allowCollectForensicPackage: true,
    allowSetRemovableReadOnly: false,
    allowRestoreRemovableWriteAccess: false,
    allowDisableUsbDevice: false,
    allowEnableUsbDevice: false,
    requireReason: true,
    maximumCommandTtlSeconds: 900,
    humanApprovalRequiredForContainment: true,
    ...((override?.dashboard_controls ?? {}) as Partial<AgentPolicyDocument["dashboardControls"]>),
  };
  if (pilot) {
    privacy.collectClipboardMetadata = false;
    privacy.collectForegroundApplicationName = false;
    sensitiveDataGuard.enabled = false;
    for (const key of Object.keys(dashboardControls)) {
      if (key.startsWith("allow")) Object.assign(dashboardControls, { [key]: false });
    }
  }
  const material = `${agent.policyId}:${version}:${JSON.stringify(risk)}:${JSON.stringify(capabilities)}:${JSON.stringify(privacy)}:${JSON.stringify(performance)}:${JSON.stringify(aiGovernance)}:${JSON.stringify(sensitiveDataGuard)}:${JSON.stringify(endpointOperations)}:${JSON.stringify(deviceControls)}:${JSON.stringify(dashboardControls)}:agent-control-v4`;
  return {
    schemaVersion: "1.0",
    policyId: agent.policyId,
    version,
    issuedAt: new Date().toISOString(),
    heartbeatIntervalSeconds: Number(process.env.AGENT_HEARTBEAT_INTERVAL_SECONDS ?? "15"),
    commandPollIntervalSeconds: Number(process.env.AGENT_COMMAND_POLL_INTERVAL_SECONDS ?? "10"),
    eventBatch: {
      maximumEvents: Number(process.env.AGENT_EVENT_BATCH_MAXIMUM ?? "100"),
      maximumDelaySeconds: 10,
    },
    capabilities,
    privacy,
    performance,
    risk,
    dashboardControls,
    deviceControls,
    aiGovernance,
    sensitiveDataGuard,
    endpointOperations,
    network: { approvedDomains: [], collectPacketContent: false },
    dataMovement: { extensions: [], monitoredLocations: [], collectFileContent: false },
    etag: `\"${Buffer.from(material).toString("base64url")}\"`,
  };
}
