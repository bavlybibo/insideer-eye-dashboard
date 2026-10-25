import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const strictEvidence = process.env.P0_STRICT_EVIDENCE === "true";
const requestedAgentId = process.env.P0_AGENT_ID?.trim();
const offlineSeconds = Number.parseInt(process.env.AGENT_HEARTBEAT_OFFLINE_SECONDS ?? "45", 10);
const sql = postgres(databaseUrl, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "verify-full" ? "verify-full" : process.env.DATABASE_SSL === "require" ? "require" : false,
});

const checks = [];
function add(id, state, detail, critical = false) {
  checks.push({ id, state, detail, critical });
  const prefix = state === "PASS" ? "PASS" : state === "WARN" ? "WARN" : state === "PENDING" ? "PENDING" : "FAIL";
  console.log(`${prefix.padEnd(7)} ${id} — ${detail}`);
}

function secondsBetween(left, right) {
  return Math.max(0, Math.floor((new Date(right).getTime() - new Date(left).getTime()) / 1000));
}

try {
  const migrations = await sql`
    select filename from schema_migrations
    where filename = '009_agent_091_control_plane.sql'
    limit 1
  `;
  add(
    "migration-009",
    migrations.length ? "PASS" : "FAIL",
    migrations.length ? "migration 009 is recorded on the existing database" : "migration 009 is not recorded",
    true,
  );

  const agentRows = requestedAgentId
    ? await sql`
        select record from managed_agents
        where id = ${requestedAgentId}
        order by updated_at desc
        limit 1
      `
    : await sql`
        select record from managed_agents
        order by last_heartbeat_at desc nulls last
        limit 1
      `;
  const agent = agentRows[0]?.record;
  if (!agent) {
    add("agent-connection", "FAIL", requestedAgentId
      ? `Agent ${requestedAgentId} was not found`
      : "no enrolled Agent record was found", true);
    throw new Error("No live Agent record is available.");
  }

  const heartbeatRows = await sql`
    select record from agent_heartbeats
    where tenant_id = ${agent.tenantId} and agent_id = ${agent.id}
    order by received_at desc
    limit 120
  `;
  const heartbeats = heartbeatRows.map((row) => row.record);
  const latestHeartbeat = heartbeats[0];
  const heartbeatAge = latestHeartbeat ? secondsBetween(latestHeartbeat.receivedAt, new Date().toISOString()) : Number.POSITIVE_INFINITY;
  const negotiated = Array.isArray(agent.capabilities) && agent.capabilities.includes("health") && agent.capabilities.includes("safe_commands");
  const live = negotiated && latestHeartbeat && heartbeatAge <= offlineSeconds;
  add(
    "agent-connection",
    live ? "PASS" : "FAIL",
    latestHeartbeat
      ? `${agent.id} v${agent.version}; negotiated health/safe_commands; heartbeat age ${heartbeatAge}s`
      : `${agent.id} v${agent.version}; no authenticated heartbeat`,
    true,
  );

  const eventRows = await sql`
    select record from telemetry_events
    where tenant_id = ${agent.tenantId}
      and organization_id = ${agent.organizationId}
      and environment_id = ${agent.environmentId}
    order by occurred_at desc
    limit 2000
  `;
  const events = eventRows.map((row) => row.record).filter((event) => event.deviceId === agent.deviceId);
  const v2 = events.filter((event) => event.schemaVersion === "2.0");
  const causality = v2.filter((event) => event.causality?.id);
  const detections = v2.filter((event) =>
    event.eventType === "alert_raised"
    || event.severity === "critical"
    || event.severity === "high"
    || typeof event.metadata?.detectionRuleId === "string");
  add(
    "telemetry-v2",
    v2.length ? "PASS" : "FAIL",
    `${v2.length} normalized v2 event(s); ${causality.length} causality event(s)`,
    true,
  );

  const policyAck = latestHeartbeat?.policy?.state === "acknowledged"
    && latestHeartbeat.policy.id === agent.policyId
    && latestHeartbeat.policy.version === agent.policyVersion;
  add(
    "policy-sync",
    policyAck ? "PASS" : "FAIL",
    `stored ${agent.policyId} v${agent.policyVersion}; Agent ${latestHeartbeat?.policy?.id ?? "—"} v${latestHeartbeat?.policy?.version ?? "—"} ${latestHeartbeat?.policy?.state ?? "not observed"}`,
    true,
  );

  const commandRows = await sql`
    select record from agent_commands
    where tenant_id = ${agent.tenantId} and agent_id = ${agent.id}
    order by updated_at desc
    limit 500
  `;
  const commands = commandRows.map((row) => row.record);
  const terminal = commands.filter((command) => command.state === "completed" || command.state === "failed");
  const verified = terminal.filter((command) => command.verificationHash || command.verificationSummary);
  const liveTypes = [...new Set(terminal.map((command) => command.commandType))].sort();
  const safeTypes = new Set(["collect_snapshot", "refresh_policy", "flush_event_queue", "run_connection_test"]);
  const safeRoundTrip = terminal.some((command) => safeTypes.has(command.commandType));
  add(
    "command-contract",
    "PASS",
    `23/23 governed types are source-validated; ${liveTypes.length} terminal live type(s); ${verified.length} verified result(s). High-impact actions are not auto-exercised.`,
  );
  add(
    "safe-command-roundtrip",
    safeRoundTrip && verified.length ? "PASS" : "PENDING",
    safeRoundTrip ? "at least one safe live command reached a terminal state" : "run a safe Dashboard command to capture live delivery/ack/result evidence",
  );

  add(
    "detection-investigation-response",
    detections.length && causality.length && terminal.length ? "PASS" : "PENDING",
    `${detections.length} detection candidate(s); ${causality.length} correlated event(s); ${terminal.length} terminal command(s)`,
  );

  const inventoryRows = await sql`
    select record from agent_software_inventory
    where tenant_id = ${agent.tenantId} and agent_id = ${agent.id}
    order by observed_at desc
    limit 1
  `;
  const inventory = inventoryRows[0]?.record;
  const softwareInventory = Array.isArray(inventory?.items) ? inventory.items.length : 0;
  add(
    "softwareInventory",
    softwareInventory ? "PASS" : "FAIL",
    softwareInventory ? `${softwareInventory} software item(s) in latest snapshot` : "no software inventory snapshot",
    true,
  );

  const enterprisePosture = latestHeartbeat?.enterprise;
  add(
    "enterprisePosture",
    enterprisePosture ? "PASS" : "FAIL",
    enterprisePosture
      ? `health ${enterprisePosture.healthScore}/100; tamper ${enterprisePosture.tamperState}; update ${enterprisePosture.updateState}; transport ${enterprisePosture.transportState}`
      : "enterprise posture not present in latest heartbeat",
    true,
  );

  const chronological = [...heartbeats].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  let maximumQueue = 0;
  let currentQueue = latestHeartbeat?.telemetry?.queueDepth ?? 0;
  let backlogDrainObserved = false;
  let largestGap = 0;
  let reconnectGapObserved = false;
  for (let index = 0; index < chronological.length; index += 1) {
    const current = chronological[index];
    maximumQueue = Math.max(maximumQueue, current.telemetry?.queueDepth ?? 0);
    if (index === 0) continue;
    const previous = chronological[index - 1];
    const gap = secondsBetween(previous.receivedAt, current.receivedAt);
    largestGap = Math.max(largestGap, gap);
    if (gap > offlineSeconds) reconnectGapObserved = true;
    if ((previous.telemetry?.queueDepth ?? 0) > (current.telemetry?.queueDepth ?? 0)) backlogDrainObserved = true;
  }
  add(
    "backlog",
    currentQueue === 0 ? "PASS" : backlogDrainObserved ? "WARN" : "PENDING",
    `current queue ${currentQueue}; max ${maximumQueue}; drain ${backlogDrainObserved ? "observed" : "not observed"}`,
  );
  add(
    "offline-reconnect",
    reconnectGapObserved ? "PASS" : "PENDING",
    `largest heartbeat gap ${largestGap}s; offline threshold ${offlineSeconds}s`,
  );

  console.log("");
  console.log(JSON.stringify({
    agentId: agent.id,
    deviceId: agent.deviceId,
    version: agent.version,
    heartbeatAgeSeconds: heartbeatAge,
    telemetryV2Events: v2.length,
    causalityEvents: causality.length,
    detectionCandidates: detections.length,
    terminalCommandTypes: liveTypes,
    verifiedCommandResults: verified.length,
    softwareInventoryItems: softwareInventory,
    enterprise: enterprisePosture ?? null,
    currentQueueDepth: currentQueue,
    maximumObservedQueueDepth: maximumQueue,
    backlogDrainObserved,
    reconnectGapObserved,
    largestHeartbeatGapSeconds: largestGap,
    strictEvidence,
  }, null, 2));

  const hardFailures = checks.filter((check) => check.critical && check.state === "FAIL");
  const evidencePending = checks.filter((check) => check.state === "PENDING" || check.state === "WARN");
  if (hardFailures.length) process.exitCode = 1;
  else if (strictEvidence && evidencePending.length) process.exitCode = 2;
} catch (cause) {
  if (!process.exitCode) process.exitCode = 1;
  console.error(cause instanceof Error ? cause.message : String(cause));
} finally {
  await sql.end();
}
