import process from "node:process";
import postgres from "postgres";

const LABEL = "SYNTHETIC DEVELOPMENT DATA";
const PREFIX = "sd1_";
const scope = { tenantId: "tenant_insideer_demo", organizationId: "org_finco_demo", environmentId: "env_production" };
const action = process.argv[2] ?? "status";

try {
  process.loadEnvFile?.(".env.local");
} catch {}

function refuse(message) {
  console.error(`Visual QA fixtures refused: ${message}`);
  process.exit(2);
}
if (process.env.NODE_ENV === "production") refuse("NODE_ENV is production.");
if (process.env.VISUAL_QA_FIXTURES_ENABLED !== "true") refuse("VISUAL_QA_FIXTURES_ENABLED=true is required.");
if (!["apply", "cleanup", "status"].includes(action)) refuse("action must be apply, cleanup, or status.");

const databaseUrl = process.env.DATABASE_RUNTIME_URL ?? process.env.DATABASE_URL;
if (!databaseUrl) refuse("DATABASE_RUNTIME_URL or DATABASE_URL is required.");
const parsed = new URL(databaseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) refuse("database host must be loopback.");

const sql = postgres(databaseUrl, { max: 1, connect_timeout: 5, idle_timeout: 2 });
const iso = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const withScope = (work) =>
  sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
    return work(tx);
  });

async function cleanup(tx) {
  await tx`delete from support_messages where id like ${`${PREFIX}%`}`;
  await tx`delete from support_tickets where id like ${`${PREFIX}%`}`;
  await tx`delete from response_actions where id like ${`${PREFIX}%`}`;
  await tx`delete from incident_evidence where id like ${`${PREFIX}%`}`;
  await tx`delete from insider_incidents where id like ${`${PREFIX}%`}`;
  await tx`delete from telemetry_events where id like ${`${PREFIX}%`} or simulated_scenario_id like ${`${PREFIX}%`}`;
  await tx`delete from detection_rule_runs where id like ${`${PREFIX}%`}`;
  await tx`delete from detection_rule_backtests where id like ${`${PREFIX}%`}`;
  await tx`delete from detection_rules where id like ${`${PREFIX}%`}`;
  await tx`delete from agent_exposure_assessments where agent_id like ${`${PREFIX}%`}`;
  await tx`delete from agent_software_inventory where agent_id like ${`${PREFIX}%`}`;
  await tx`delete from managed_agents where id like ${`${PREFIX}%`}`;
  await tx`delete from agent_enrollments where id like ${`${PREFIX}%`}`;
}

function agent(index) {
  const id = `${PREFIX}agent_${String(index + 1).padStart(2, "0")}`;
  const status =
    index % 13 === 0 ? "offline" : index % 9 === 0 ? "outdated" : index % 7 === 0 ? "attention" : "healthy";
  const telemetryState = status === "offline" ? "delayed" : index % 11 === 0 ? "disabled" : "streaming";
  const policyState = index % 10 === 0 ? "pending" : index % 17 === 0 ? "failed" : "acknowledged";
  const capabilities = [
    "health",
    "process_activity",
    "registry_activity",
    "data_movement",
    "network_attribution",
    "usb_port_monitoring",
    "foreground_activity",
    "clipboard_activity",
    "removable_transfer_correlation",
    "safe_commands",
  ];
  const sensorStates = capabilities.map((capability) => ({
    id: capability,
    state: index % 11 === 0 && capability === "network_attribution" ? "degraded" : "active",
    lastObservedAt: iso(index + 1),
    supported: true,
    fidelity: "native_live",
  }));
  return {
    ...scope,
    id,
    deviceId: `${PREFIX}device_${String(index + 1).padStart(2, "0")}`,
    enrollmentId: `${PREFIX}enrollment_${String(index + 1).padStart(2, "0")}`,
    hostname: `FINCO-${index < 36 ? "WS" : "SRV"}-${String(index + 1).padStart(3, "0")}`,
    os: index % 14 === 0 ? "linux" : "windows",
    architecture: "x64",
    channel: index % 12 === 0 ? "preview" : "stable",
    version: index % 9 === 0 ? "0.62.1" : "0.63.3",
    latestVersion: "0.63.3",
    status,
    enabled: true,
    healthScore: status === "healthy" ? 96 - (index % 8) : status === "offline" ? 28 : 63,
    firstConnectedAt: iso(60 * 24 * 30),
    lastHeartbeatAt: status === "offline" ? iso(180 + index) : iso((index % 4) + 1),
    lastEventAt: iso((index % 5) + 1),
    policyId: "policy_finco_endpoint",
    policyVersion: policyState === "acknowledged" ? "24" : "23",
    policyState,
    telemetryState,
    queuedTelemetryEvents: telemetryState === "streaming" ? index % 4 : 80 + index,
    departmentId: `dept_${index % 5}`,
    departmentName: ["Finance", "Engineering", "Legal", "Sales", "Operations"][index % 5],
    siteId: `site_${index % 3}`,
    siteName: ["Cairo", "London", "New York"][index % 3],
    owner: `employee.${index + 1}@finco.example`,
    installationSource: index % 3 ? "mdm" : "manual",
    capabilities,
    sensorStates,
    integrityState: index % 19 === 0 ? "warning" : "verified",
    lastError: status === "offline" ? "Heartbeat outside the healthy window." : undefined,
    createdAt: iso(60 * 24 * 30),
    updatedAt: iso(index + 1),
    fixtureLabel: LABEL,
  };
}

function event(index, agents) {
  const owner = agents[index % agents.length];
  const eventId = `${PREFIX}event_${String(index + 1).padStart(3, "0")}`;
  const mode = index % 10;
  const eventType =
    mode < 2
      ? "network_connection"
      : mode === 2
        ? "network_listener"
        : mode === 3
          ? "process_start"
          : mode === 4
            ? "file_created"
            : mode === 5
              ? "alert_raised"
              : mode === 6
                ? "registry_persistence_change"
                : mode === 7
                  ? "foreground_application_changed"
                  : mode === 8
                    ? "clipboard_activity"
                    : "removable_storage_connected";
  const isAlert = eventType === "alert_raised";
  const processNames = ["powershell.exe", "excel.exe", "chrome.exe", "python.exe", "outlook.exe", "backup-agent.exe"];
  const processName = processNames[index % processNames.length];
  const severity = isAlert
    ? ["critical", "high", "medium", "low"][index % 4]
    : index % 17 === 0
      ? "medium"
      : "informational";
  return {
    ...scope,
    eventId,
    schemaVersion: "2.0",
    agentSessionId: `${PREFIX}session_${index % 8}`,
    sourceSequenceNumber: index + 1,
    userId: `employee.${(index % 42) + 1}@finco.example`,
    deviceId: owner.deviceId,
    occurredAt: iso(index * 3),
    ingestedAt: iso(index * 3),
    source: "insideer-eye-agent",
    eventType,
    severity,
    privacyClassification: "metadata",
    truthState: index % 37 === 0 ? "partial" : "provider_observed",
    correlationId: `${PREFIX}correlation_${Math.floor(index / 3)}`,
    confidence: isAlert ? 88 : 96,
    process: {
      name: processName,
      pid: 2100 + index,
      parentName: index % 5 === 0 ? "winword.exe" : "explorer.exe",
      privileged: index % 13 === 0,
      foreground: index % 7 === 0,
      sessionId: `${PREFIX}interactive_session_${index % 8}`,
      signatureStatus: index % 19 === 0 ? "unknown" : "valid",
      publisher: "Finco approved software",
    },
    ...(eventType.startsWith("network_")
      ? {
          destination: {
            ip: index % 4 ? `10.24.${index % 16}.${(index % 220) + 10}` : `203.0.113.${(index % 120) + 1}`,
            domain: index % 4 ? undefined : `service-${index % 9}.example.net`,
            localIp: `10.10.${index % 8}.${(index % 200) + 10}`,
            localPort: eventType === "network_listener" ? 4400 + index : 51000 + index,
            remotePort: eventType === "network_connection" ? [443, 53, 445, 3389][index % 4] : undefined,
            protocol: index % 5 ? "TCP" : "UDP",
            direction: eventType === "network_listener" ? "inbound" : "outbound",
            addressScope: index % 4 ? "private" : "public",
            approved: index % 11 !== 0,
          },
        }
      : {}),
    ...(eventType === "file_created"
      ? {
          file: {
            name: `quarterly-${index}.xlsx`,
            extension: "xlsx",
            classification: index % 10 === 0 ? "restricted" : "internal",
            pathHash: `sha256:${index.toString(16).padStart(64, "0")}`,
          },
        }
      : {}),
    simulatedScenarioId: index % 31 === 0 ? `${PREFIX}scenario_simulated` : `${PREFIX}scenario_populated`,
    metadata: {
      fixtureLabel: LABEL,
      alertTitle: isAlert
        ? [
            "Encoded PowerShell execution",
            "Unapproved public destination",
            "Bulk finance export",
            "Agent integrity warning",
          ][index % 4]
        : undefined,
      alertCategory: isAlert ? "behavioral_detection" : undefined,
      alertFingerprint: isAlert ? `${PREFIX}alert_${String(Math.floor(index / 6)).padStart(2, "0")}` : undefined,
      responseState: isAlert && index % 4 === 0 ? "available" : "unavailable",
      evidenceCompleteness: isAlert ? (index % 5 === 0 ? "partial" : "complete") : undefined,
      ...(eventType === "registry_persistence_change"
        ? {
            registryOperation: index % 2 ? "set_value" : "create_key",
            registryKeyHash: `sha256:${(index + 4096).toString(16).padStart(64, "0")}`,
            persistenceKind: index % 2 ? "user_run_key" : "machine_run_key",
            processId: 2100 + index,
          }
        : {}),
      ...(eventType === "foreground_application_changed"
        ? { foregroundApplication: processName, previousApplication: "explorer.exe" }
        : {}),
      ...(eventType === "clipboard_activity"
        ? { clipboardFormat: index % 2 ? "text_metadata" : "file_list_metadata", clipboardBytes: 256 + index }
        : {}),
      ...(eventType === "removable_storage_connected"
        ? { deviceIdentifierHash: `sha256:${(index + 8192).toString(16).padStart(64, "0")}`, busType: "usb" }
        : {}),
    },
  };
}

function incident(index, events) {
  const linked = events.filter((event) => event.eventType === "alert_raised").slice(index * 5, index * 5 + 5);
  const id = `${PREFIX}incident_${index + 1}`;
  return {
    ...scope,
    id,
    title: [
      "Finance export from unusual process lineage",
      "Repeated public destination access",
      "Endpoint integrity and policy drift",
    ][index],
    summary:
      "Synthetic bounded investigation combining detections, endpoint evidence, analyst review, and governed response truth.",
    status: ["investigating", "contained", "monitoring"][index],
    severity: ["critical", "high", "medium"][index],
    category: "endpoint",
    createdAt: iso(240 - index * 30),
    updatedAt: iso(35 - index * 8),
    ownerId: "analyst@finco.example",
    relatedUserId: linked[0]?.userId,
    relatedDeviceId: linked[0]?.deviceId,
    detectionIds: linked.map((item) => item.eventId),
    eventIds: linked.map((item) => item.eventId),
    evidenceIds: linked.map((_, itemIndex) => `${PREFIX}evidence_${index}_${itemIndex}`),
    riskAssessmentId: `${PREFIX}risk_${index}`,
    evidenceCompleteness: index === 0 ? 84 : 96,
    source: "visual-qa-fixture",
    truthState: "provider_observed",
    version: 1,
    fixtureLabel: LABEL,
  };
}

async function apply(tx) {
  await cleanup(tx);
  const agents = Array.from({ length: 50 }, (_, index) => agent(index));
  for (const row of agents) {
    const enrollment = {
      ...scope,
      id: row.enrollmentId,
      state: "connected",
      hostname: row.hostname,
      os: row.os,
      architecture: row.architecture,
      channel: row.channel,
      policyId: row.policyId,
      departmentId: row.departmentId,
      siteId: row.siteId,
      enrollmentMethod: "mdm",
      tokenPrefix: "fixture",
      expiresAt: iso(-60 * 24),
      requestedBy: "visual-qa",
      reason: LABEL,
      idempotencyKey: row.enrollmentId,
      auditReference: `${row.enrollmentId}:audit`,
      lastTransitionAt: row.firstConnectedAt,
      createdAt: row.firstConnectedAt,
      updatedAt: row.updatedAt,
    };
    await tx`insert into agent_enrollments (id,tenant_id,organization_id,environment_id,state,hostname,os,architecture,channel,policy_id,department_id,site_id,enrollment_method,token_hash,token_prefix,expires_at,consumed_at,requested_by,reason,idempotency_key,audit_reference,last_transition_at,record,created_at,updated_at) values (${enrollment.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${enrollment.state},${enrollment.hostname},${enrollment.os},${enrollment.architecture},${enrollment.channel},${enrollment.policyId},${enrollment.departmentId},${enrollment.siteId},${enrollment.enrollmentMethod},${`fixture_hash_${enrollment.id}`},${enrollment.tokenPrefix},${enrollment.expiresAt},${enrollment.lastTransitionAt},${enrollment.requestedBy},${enrollment.reason},${enrollment.idempotencyKey},${enrollment.auditReference},${enrollment.lastTransitionAt},${tx.json(enrollment)},${enrollment.createdAt},${enrollment.updatedAt})`;
    await tx`insert into managed_agents (id,device_id,enrollment_id,tenant_id,organization_id,environment_id,hostname,os,architecture,channel,version,latest_version,status,health_score,first_connected_at,last_heartbeat_at,last_event_at,policy_id,policy_version,policy_state,telemetry_state,queued_telemetry_events,department_id,department_name,site_id,site_name,owner,installation_source,capabilities,sensor_states,integrity_state,last_error,record,created_at,updated_at) values (${row.id},${row.deviceId},${row.enrollmentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.hostname},${row.os},${row.architecture},${row.channel},${row.version},${row.latestVersion},${row.status},${row.healthScore},${row.firstConnectedAt},${row.lastHeartbeatAt ?? null},${row.lastEventAt ?? null},${row.policyId},${row.policyVersion},${row.policyState},${row.telemetryState},${row.queuedTelemetryEvents},${row.departmentId},${row.departmentName},${row.siteId},${row.siteName},${row.owner},${row.installationSource},${tx.json(row.capabilities)},${tx.json(row.sensorStates)},${row.integrityState},${row.lastError ?? null},${tx.json(row)},${row.createdAt},${row.updatedAt})`;
  }
  const command = {
    ...scope,
    id: `${PREFIX}command_verified_01`,
    agentId: `${PREFIX}agent_07`,
    commandType: "run_connection_test",
    state: "completed",
    reason: `${LABEL}: verify persisted command receipt and lifecycle rendering.`,
    parameters: {},
    requestedBy: "fixture-analyst",
    idempotencyKey: `${PREFIX}command_verified_01`,
    createdAt: iso(18),
    queuedAt: iso(17),
    deliveredAt: iso(16),
    acknowledgedAt: iso(15),
    startedAt: iso(14),
    verificationStartedAt: iso(13),
    completedAt: iso(12),
    expiresAt: iso(-30),
    agentResult: {
      schemaVersion: "1.0",
      summary: "Authenticated control-plane reachability verified by synthetic development fixture.",
      executionReceipt: {
        schemaVersion: "1.0",
        commandId: `${PREFIX}command_verified_01`,
        commandType: "run_connection_test",
        agentReceivedAt: iso(16),
        executionStartedAt: iso(14),
        verificationObservedAt: iso(12),
        verificationState: "exact_target_verified",
        targetVerified: true,
        rollbackAvailable: false,
      },
    },
    verificationSummary: "Authenticated connection test completed and evidence hash matched.",
    verificationHash: "53d43283404c4f4e5f3434c2c0a7980240af61efc9c8849f628cb300309cb833",
    auditReference: `${PREFIX}command_verified_01:audit`,
    version: 7,
    updatedAt: iso(12),
    fixtureLabel: LABEL,
  };
  await tx`insert into agent_commands (id,agent_id,tenant_id,organization_id,environment_id,command_type,state,reason,parameters,requested_by,idempotency_key,created_at,queued_at,delivered_at,acknowledged_at,started_at,verification_started_at,completed_at,expires_at,agent_result,verification_summary,verification_hash,audit_reference,version,record,updated_at) values (${command.id},${command.agentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${command.commandType},${command.state},${command.reason},${tx.json(command.parameters)},${command.requestedBy},${command.idempotencyKey},${command.createdAt},${command.queuedAt},${command.deliveredAt},${command.acknowledgedAt},${command.startedAt},${command.verificationStartedAt},${command.completedAt},${command.expiresAt},${tx.json(command.agentResult)},${command.verificationSummary},${command.verificationHash},${command.auditReference},${command.version},${tx.json(command)},${command.updatedAt})`;
  const transitions = ["queued", "delivered", "acknowledged", "running", "verifying", "completed"];
  for (let index = 0; index < transitions.length; index += 1) {
    const event = {
      ...scope,
      id: `${PREFIX}command_event_${String(index + 1).padStart(2, "0")}`,
      commandId: command.id,
      agentId: command.agentId,
      previousState: index === 0 ? "approved" : transitions[index - 1],
      newState: transitions[index],
      actorType: index < 2 ? "system" : "agent",
      actorId: index < 2 ? "backend-core" : command.agentId,
      reason: `${LABEL}: immutable command transition.`,
      observedAt: iso(17 - index),
    };
    await tx`insert into agent_command_events (id,command_id,agent_id,tenant_id,organization_id,environment_id,previous_state,new_state,actor_type,actor_id,reason,observed_at,record) values (${event.id},${event.commandId},${event.agentId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${event.previousState},${event.newState},${event.actorType},${event.actorId},${event.reason},${event.observedAt},${tx.json(event)})`;
  }
  const events = Array.from({ length: 180 }, (_, index) => event(index, agents));
  for (const row of events)
    await tx`insert into telemetry_events (id,tenant_id,organization_id,environment_id,event_type,occurred_at,truth_state,simulated_scenario_id,record) values (${row.eventId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.eventType},${row.occurredAt},${row.truthState},${row.simulatedScenarioId},${tx.json(row)})`;

  const incidents = Array.from({ length: 3 }, (_, index) => incident(index, events));
  for (const row of incidents) {
    await tx`insert into insider_incidents (id,tenant_id,organization_id,environment_id,status,severity,related_user_id,related_device_id,truth_state,updated_at,record) values (${row.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.status},${row.severity},${row.relatedUserId ?? null},${row.relatedDeviceId ?? null},${row.truthState},${row.updatedAt},${tx.json(row)})`;
    for (let i = 0; i < 5; i++) {
      const source = events.filter((item) => item.eventType === "alert_raised")[i + incidents.indexOf(row) * 5];
      const evidence = {
        ...scope,
        id: `${PREFIX}evidence_${incidents.indexOf(row)}_${i}`,
        incidentId: row.id,
        eventId: source.eventId,
        type: "telemetry_event",
        title: source.metadata.alertTitle,
        summary: "Provider-observed endpoint evidence retained for the synthetic investigation storyline.",
        source: source.source,
        observedAt: source.occurredAt,
        collectedAt: source.ingestedAt,
        integrityHash: `fixture-${i}`,
        confidence: source.confidence,
        privacyClassification: source.privacyClassification,
        truthState: source.truthState,
        fixtureLabel: LABEL,
      };
      await tx`insert into incident_evidence (id,tenant_id,organization_id,environment_id,incident_id,event_id,observed_at,truth_state,record) values (${evidence.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.id},${evidence.eventId},${evidence.observedAt},${evidence.truthState},${tx.json(evidence)})`;
    }
    const response = {
      ...scope,
      id: `${PREFIX}response_${incidents.indexOf(row)}`,
      incidentId: row.id,
      type: "increase_monitoring",
      state: incidents.indexOf(row) === 1 ? "verified" : "verification_pending",
      requestedBy: {
        id: "fixture-analyst",
        name: "Visual QA Analyst",
        email: "analyst@finco.example",
        role: "security_analyst",
      },
      reason: LABEL,
      target: { type: "device", id: row.relatedDeviceId },
      provider: "native_agent",
      requestedAt: iso(80),
      updatedAt: iso(20),
      verificationEvidenceIds: incidents.indexOf(row) === 1 ? [row.evidenceIds[0]] : [],
      stateHistory: [
        { state: "requested", actor: "Visual QA Analyst", occurredAt: iso(80), detail: LABEL },
        {
          state: incidents.indexOf(row) === 1 ? "verified" : "verification_pending",
          actor: "Native Agent",
          occurredAt: iso(20),
          detail: "Synthetic response receipt.",
        },
      ],
      version: 1,
      fixtureLabel: LABEL,
    };
    await tx`insert into response_actions (id,tenant_id,organization_id,environment_id,incident_id,state,version,updated_at,record) values (${response.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${row.id},${response.state},${response.version},${response.updatedAt},${tx.json(response)})`;
  }

  const ruleStates = [
    ["Draft encoded-shell review", "draft", "never_triggered"],
    ["Production public destination detection", "enabled", "healthy"],
    ["Broken inventory query", "testing", "query_failing"],
    ["High-volume process baseline", "validated", "excessive_volume"],
    ["Validated finance export", "enabled", "healthy"],
  ];
  for (let index = 0; index < ruleStates.length; index++) {
    const [name, state, health] = ruleStates[index];
    const id = `${PREFIX}rule_${index + 1}`;
    const row = {
      ...scope,
      id,
      name,
      description: `${LABEL}: ${name}`,
      ownerId: "fixture-analyst",
      state,
      health,
      currentVersion: index + 1,
      query: { table: "EndpointEvents", timeRangeHours: 24, filters: [], project: [], limit: 500 },
      severity: ["high", "critical", "medium", "high", "critical"][index],
      mitreTechniques: ["T1059.001"],
      mitreTactics: ["TA0002"],
      entityFields: ["deviceId", "userId"],
      scheduleMinutes: 60,
      lookbackHours: 24,
      thresholdCount: 1,
      suppressionMinutes: 60,
      deduplicationFields: ["deviceId"],
      exceptions: [],
      evidenceFields: ["eventId", "process.name"],
      maxAlertsPerRun: 100,
      nextRunAt: state === "enabled" ? iso(-30) : undefined,
      lastValidatedAt: state !== "draft" ? iso(180) : undefined,
      lastValidatedVersion: state !== "draft" ? index + 1 : undefined,
      lastBacktestAt: index > 1 ? iso(120) : undefined,
      lastBacktestVersion: index > 1 ? index + 1 : undefined,
      lastRunAt: index === 2 ? iso(40) : index ? iso(20) : undefined,
      lastMatchAt: health === "healthy" ? iso(25) : undefined,
      lastRunDurationMs: 180 + index * 40,
      lastRunRowCount: 120 + index * 80,
      lastRunMatchCount: health === "healthy" ? 6 : health === "excessive_volume" ? 116 : 0,
      consecutiveNoMatchRuns: health === "never_triggered" ? 4 : 0,
      lastError: health === "query_failing" ? "Unknown projected field: legacyCommandLine" : undefined,
      lifecycleHistory: [{ state, actorId: "fixture-analyst", at: iso(240), reason: LABEL }],
      createdAt: iso(360),
      updatedAt: iso(15 + index),
      fixtureLabel: LABEL,
    };
    await tx`insert into detection_rules (id,tenant_id,organization_id,environment_id,name,description,owner_id,state,health,severity,current_version,schedule_minutes,lookback_hours,threshold_count,suppression_minutes,max_alerts_per_run,next_run_at,last_validated_at,last_validated_version,last_backtest_at,last_backtest_version,last_run_at,last_match_at,last_run_duration_ms,last_run_row_count,last_run_match_count,consecutive_no_match_runs,last_error,record,created_at,updated_at) values (${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${name},${row.description},${row.ownerId},${state},${health},${row.severity},${row.currentVersion},${row.scheduleMinutes},${row.lookbackHours},${row.thresholdCount},${row.suppressionMinutes},${row.maxAlertsPerRun},${row.nextRunAt ?? null},${row.lastValidatedAt ?? null},${row.lastValidatedVersion ?? null},${row.lastBacktestAt ?? null},${row.lastBacktestVersion ?? null},${row.lastRunAt ?? null},${row.lastMatchAt ?? null},${row.lastRunDurationMs},${row.lastRunRowCount},${row.lastRunMatchCount},${row.consecutiveNoMatchRuns},${row.lastError ?? null},${tx.json(row)},${row.createdAt},${row.updatedAt})`;
    if (index > 1) {
      const back = {
        ...scope,
        id: `${PREFIX}backtest_${index}`,
        ruleId: id,
        ruleVersion: row.currentVersion,
        actorId: "fixture-analyst",
        windowHours: 24,
        rawRowCount: 480,
        eligibleRowCount: 460,
        excludedRowCount: 20,
        matchCount: index === 3 ? 180 : 8,
        distinctDevices: index === 3 ? 44 : 4,
        distinctUsers: index === 3 ? 39 : 3,
        durationMs: 840,
        volumeState: index === 3 ? "excessive" : "normal",
        examples: [],
        createdAt: iso(110),
      };
      await tx`insert into detection_rule_backtests (id,tenant_id,organization_id,environment_id,rule_id,rule_version,actor_id,window_hours,raw_row_count,eligible_row_count,excluded_row_count,match_count,distinct_devices,distinct_users,duration_ms,volume_state,record,created_at) values (${back.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${id},${back.ruleVersion},${back.actorId},${back.windowHours},${back.rawRowCount},${back.eligibleRowCount},${back.excludedRowCount},${back.matchCount},${back.distinctDevices},${back.distinctUsers},${back.durationMs},${back.volumeState},${tx.json(back)},${back.createdAt})`;
    }
  }

  for (let index = 0; index < 25; index++) {
    const owner = agents[index];
    const observedAt = iso(20 + index);
    const snapshot = {
      schemaVersion: "software-inventory-v1",
      snapshotId: `${PREFIX}inventory_${index}`,
      deviceId: owner.deviceId,
      observedAt,
      items: [
        {
          softwareId: `software_${index}`,
          vendor: index % 2 ? "Contoso" : "Fabrikam",
          name: index % 3 ? "Finance Desktop" : "Legacy Transfer Client",
          version: `${2 + (index % 4)}.${index % 10}`,
          architecture: "x64",
          scope: "machine",
          installSource: "mdm",
          productCodeCpe: `cpe:2.3:a:fixture:product:${index}`,
          endOfSupportStatus: index % 7 === 0 ? "end_of_support" : "supported",
          observedAt,
        },
      ],
    };
    const finding = {
      cveId: `CVE-2026-${String(4100 + index).padStart(4, "0")}`,
      softwareId: `software_${index}`,
      softwareName: snapshot.items[0].name,
      softwareVersion: snapshot.items[0].version,
      severity: index % 5 === 0 ? "critical" : "high",
      cvssScore: 8.1 + (index % 2),
      knownExploited: index % 5 === 0,
      kevStatus: index % 5 === 0 ? "confirmed" : "not_listed",
      exploitAvailable: index % 4 === 0,
      ransomwareObserved: index % 8 === 0,
      epssProbability: 0.12 + index / 100,
      epssPercentile: 0.74 + index / 1000,
      epssScoreDate: iso(1440),
      epssStatus: "available",
      fixedVersion: index % 6 === 0 ? null : `${3 + (index % 4)}.0`,
      exposureScore: 62 + index,
      scoreReasons: ["Observed installed version", "Provider vulnerability match"],
      provider: "fixture_provider",
      providerUpdatedAt: observedAt,
    };
    const assessment = {
      schemaVersion: "software-exposure-v1",
      assessmentId: `${PREFIX}assessment_${index}`,
      inventorySnapshotId: snapshot.snapshotId,
      provider: "fixture_provider",
      assessedAt: observedAt,
      findings: [finding],
      matchedSoftwareCount: 1,
      unsupportedSoftwareCount: 0,
      endOfSupportSoftwareCount: index % 7 === 0 ? 1 : 0,
      signalHealth: { nvd: "available", cisaKev: index % 9 === 0 ? "partial" : "available", epss: "available" },
    };
    await tx`insert into agent_software_inventory (tenant_id,organization_id,environment_id,agent_id,device_id,snapshot_id,observed_at,received_at,record) values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${owner.id},${owner.deviceId},${snapshot.snapshotId},${observedAt},${observedAt},${tx.json(snapshot)})`;
    await tx`insert into agent_exposure_assessments (tenant_id,organization_id,environment_id,agent_id,device_id,assessment_id,inventory_snapshot_id,provider,assessed_at,record) values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${owner.id},${owner.deviceId},${assessment.assessmentId},${assessment.inventorySnapshotId},${assessment.provider},${assessment.assessedAt},${tx.json(assessment)})`;
  }

  const ticketStates = ["open", "waiting_on_employee", "in_progress", "waiting_on_it", "assigned"];
  for (let index = 0; index < 5; index++) {
    const owner = agents[index];
    const id = `${PREFIX}ticket_${index}`;
    const createdAt = iso(300 - index * 20);
    const row = {
      ...scope,
      id,
      agentId: owner.id,
      deviceId: owner.deviceId,
      endpointUserKey: owner.owner,
      category: index === 1 ? "security_review" : "endpoint_support",
      title: [
        "Agent telemetry delay",
        "Employee acknowledgement required",
        "Attended support connectivity",
        "Policy refresh verification",
        "Endpoint version drift",
      ][index],
      state: ticketStates[index],
      priority: index === 1 ? "urgent" : index === 2 ? "high" : "normal",
      owner: index === 1 ? "Security Operations" : "IT Service Desk",
      assignedTeam: index === 1 ? "security_operations" : "it_service_desk",
      firstResponseDueAt: iso(260 - index * 20),
      resolutionDueAt: iso(-240 + index * 60),
      slaPausedSeconds: 0,
      reopenCount: 0,
      createdAt,
      updatedAt: iso(12 + index),
      relatedEventId: events[index].eventId,
      unreadMessages: index % 3,
      requiresEmployeeAction: index === 1,
      fixtureLabel: LABEL,
    };
    await tx`insert into support_tickets (id,tenant_id,organization_id,environment_id,agent_id,device_id,endpoint_user_key,category,title,state,priority,owner,related_event_id,unread_messages,requires_employee_action,assigned_team,first_response_due_at,resolution_due_at,sla_paused_seconds,reopen_count,record,created_at,updated_at) values (${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${owner.id},${owner.deviceId},${owner.owner},${row.category},${row.title},${row.state},${row.priority},${row.owner},${row.relatedEventId},${row.unreadMessages},${row.requiresEmployeeAction},${row.assignedTeam},${row.firstResponseDueAt},${row.resolutionDueAt},0,0,${tx.json(row)},${row.createdAt},${row.updatedAt})`;
    for (let messageIndex = 0; messageIndex < 3; messageIndex++) {
      const message = {
        ...scope,
        id: `${PREFIX}message_${index}_${messageIndex}`,
        ticketId: id,
        agentId: owner.id,
        senderRole: messageIndex === 1 ? "employee" : "it_support",
        senderDisplayName: messageIndex === 1 ? owner.owner : "Visual QA Technician",
        body: [
          "We are reviewing the endpoint context and current Agent truth.",
          "I can reproduce the issue and am available for the consent step.",
          "Next action is recorded in the ticket; no remote access is implied.",
        ][messageIndex],
        kind: "chat",
        deliveryState: "displayed",
        createdAt: iso(90 - messageIndex * 10),
        deliveredAt: iso(89 - messageIndex * 10),
        displayedAt: iso(88 - messageIndex * 10),
        requiresAcknowledgement: false,
        quickReplies: [],
      };
      await tx`insert into support_messages (id,tenant_id,organization_id,environment_id,ticket_id,agent_id,sender_role,sender_display_name,body,kind,delivery_state,requires_acknowledgement,quick_replies,delivered_at,displayed_at,record,created_at) values (${message.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${id},${owner.id},${message.senderRole},${message.senderDisplayName},${message.body},${message.kind},${message.deliveryState},false,${tx.json([])},${message.deliveredAt},${message.displayedAt},${tx.json(message)},${message.createdAt})`;
    }
  }
}

async function status(tx) {
  const rows =
    await tx`select 'agents' as kind,count(*)::int as count from managed_agents where id like ${`${PREFIX}%`} union all select 'events',count(*)::int from telemetry_events where id like ${`${PREFIX}%`} union all select 'incidents',count(*)::int from insider_incidents where id like ${`${PREFIX}%`} union all select 'rules',count(*)::int from detection_rules where id like ${`${PREFIX}%`} union all select 'tickets',count(*)::int from support_tickets where id like ${`${PREFIX}%`}`;
  console.table(rows);
}

try {
  await withScope(async (tx) => {
    if (action === "cleanup") {
      await cleanup(tx);
      console.log(`${LABEL}: cleanup complete for ${scope.tenantId}/${scope.organizationId}/${scope.environmentId}.`);
    }
    if (action === "apply") {
      await apply(tx);
      console.log(`${LABEL}: populated visual QA fixtures applied.`);
      await status(tx);
    }
    if (action === "status") await status(tx);
  });
} finally {
  await sql.end();
}
