import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "../load-source-module.mjs";

const scope = { tenantId: "tenant_l1_test", organizationId: "org_l1_test", environmentId: "env_l1_test" };
const identity = { ...scope, agentId: "agent_l1_fixture", deviceId: "device_l1_fixture" };
const six = ["health", "process_activity", "session_presence", "network_attribution", "data_movement", "software_inventory"];
function policy() {
  return { schemaVersion: "1.0", policyId: "policy_fixture", version: "1", issuedAt: new Date().toISOString(), etag: "fixture",
    heartbeatIntervalSeconds: 15, commandPollIntervalSeconds: 10, eventBatch: { maximumEvents: 100, maximumDelaySeconds: 5 },
    capabilities: { health: true, processActivity: true, dataMovement: true, networkAttribution: true, registryActivity: true,
      usbPortMonitoring: true, foregroundActivity: true, clipboardActivity: true, removableTransferCorrelation: true, sessionPresence: true, safeCommands: true },
    privacy: { collectClipboardMetadata: true, collectForegroundApplicationName: true },
    dashboardControls: { allowCollectSnapshot: true, allowRestartAgent: true, allowQuarantineFile: true, requireReason: true, maximumCommandTtlSeconds: 300 },
    deviceControls: { approvedUsbDeviceHashes: ["fixture"], allowPerDeviceUsbControl: true },
    aiGovernance: { enabled: true }, sensitiveDataGuard: { enabled: true }, endpointOperations: { enabled: true, mode: "manage" },
  };
}
function fixture(os = "linux") {
  const at = new Date().toISOString();
  let agent = { ...scope, id: identity.agentId, deviceId: identity.deviceId, enrollmentId: "enrollment_l1_fixture", os,
    capabilities: os === "linux" ? six : ["health", "session_presence"], sensorStates: [], status: "healthy", lastHeartbeatAt: at,
    version: os === "linux" ? "0.1.1" : "0.20.0-beta.5", latestVersion: os === "linux" ? "0.1.1" : "0.20.0-beta.5",
    policyId: "policy_fixture", policyVersion: "1", policyState: "acknowledged", integrityState: "verified", installationSource: "api" };
  let heartbeat;
  let consumed;
  const receipts = [], ingested = [];
  let storedPolicy = policy();
  const repo = { providerMode: "postgres",
    async getAgent() { return agent; }, async insertHeartbeat(value) { heartbeat = value; return { created: true }; },
    async updateAgent(value) { agent = value; }, async findEnrollmentById() { return null; },
    async insertAuthorityReceipt(value) { receipts.push(value); }, async getPolicy() { return storedPolicy; },
    async getAgentByDeviceId() { return null; }, async consumeEnrollmentAndCreateAgent(value) { consumed = value; },
    async listHeartbeats() { return heartbeat ? [heartbeat] : []; }, async listCommands() { return []; }, async listCommandEvents() { return []; },
  };
  const facade = {};
  const load = sourceLoader({
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repo },
    "@/repositories/insider-risk.repository.factory": { getInsiderRiskRepository: () => ({ async listTelemetryEvents() { return []; } }) },
    "@/services/agent-control-plane/audit": { auditAgentControlPlaneEvent: async () => {} },
    "@/services/insider-risk/ingestion.service": {
      minimizeTelemetry: (value) => ({ ...value, ingestedAt: at }),
      ingestTelemetryEvent: async (value) => { ingested.push(value); return { duplicate: false }; },
    },
    "@/services/agent-control-plane.service": facade,
  });
  Object.assign(facade, load("src/services/agent-control-plane/errors.ts"));
  return { load, repo, receipts, ingested, at, agent: () => agent, heartbeat: () => heartbeat, consumed: () => consumed, setPolicy: (value) => { storedPolicy = value; } };
}
function heartbeat(f) {
  const agent = f.agent();
  return { schemaVersion: "1.3", heartbeatId: "hb_l1_fixture", observedAt: f.at, agent: { version: agent.version, capabilities: agent.capabilities, uptimeSeconds: 1, restartCount: 0 },
    resources: { cpuPercent: 0, memoryBytes: 1024 }, policy: { id: "policy_fixture", version: "1", state: "acknowledged" },
    telemetry: { queueDepth: 0 }, integrity: { state: "verified" }, clock: { skewSeconds: 0 }, sessionPresence: [],
    sensors: agent.capabilities.map((id) => ({ id, state: "active", supported: true, lastObservedAt: f.at,
      quality: { provider: id === "session_presence" ? agent.os === "linux" ? "linux_logind" : "windows_scm_wts" : "fixture_provider", coverage: "full" } })),
  };
}

test("enrollment uses explicit platform, Linux starting truth, six-capability allowlist and independent version baseline", async () => {
  for (const os of ["linux", "windows"]) {
    const f = fixture(os);
    const { hashOpaqueSecret } = f.load("src/lib/agents/secrets.ts");
    const token = "synthetic_l1_enrollment_token_only";
    f.repo.findEnrollmentById = async () => ({ ...scope, id: "enrollment_l1_fixture", state: "contract_generated", os, architecture: "x64",
      expiresAt: new Date(Date.now() + 300000).toISOString(), tokenHash: hashOpaqueSecret(token), enrollmentMethod: "api" });
    const { exchangeAgentEnrollment } = f.load("src/services/agent-control-plane/enrollment.service.ts");
    await exchangeAgentEnrollment({ schemaVersion: "1.0", enrollmentId: "enrollment_l1_fixture", enrollmentToken: token, observedAt: f.at,
      device: { deviceId: identity.deviceId, hostname: "same-name-not-platform-authority", os, architecture: "x64" },
      agent: { version: f.agent().version, channel: "stable", capabilities: [...six, "safe_commands", "registry_activity"] } }, "l1");
    assert.equal(f.consumed().agent.os, os);
    assert.equal(f.consumed().agent.latestVersion, f.agent().version);
    assert.equal(f.consumed().agent.sensorStates[0].state, os === "linux" ? "starting" : "active");
    assert.deepEqual(f.consumed().agent.capabilities, os === "linux" ? six : [...six, "safe_commands", "registry_activity"]);
  }
});

test("Linux heartbeat retains nonempty observed sessions and Authority 1.5 receipt while removing command capabilities", async () => {
  const f = fixture();
  const input = heartbeat(f);
  input.agent.capabilities = [...six, "safe_commands", "typed_containment_commands"];
  input.sessionPresence = [{ schemaVersion: "1.0", sessionId: 12, provider: "linux_logind", providerState: "observed", sessionType: "other", connectionState: "active", lockState: "unknown", lastTransitionAt: f.at, observedAt: f.at }];
  const { processAgentHeartbeat } = f.load("src/services/agent-control-plane/heartbeat.service.ts");
  await processAgentHeartbeat(identity, input, "l1");
  assert.deepEqual(f.agent().capabilities, six);
  assert.equal(f.agent().status, "healthy");
  assert.deepEqual(f.heartbeat().sessionPresence, input.sessionPresence);
  assert.equal(f.receipts[0].authorityVersion, "1.5");
  assert.equal(f.receipts[0].audienceDeviceId, identity.deviceId);
});

test("missing Linux providers do not inherit stale active state or full health; Windows behavior is preserved", async () => {
  for (const os of ["linux", "windows"]) {
    const f = fixture(os), input = heartbeat(f);
    Object.assign(f.agent(), { sensorStates: input.sensors });
    input.sensors = [];
    await f.load("src/services/agent-control-plane/heartbeat.service.ts").processAgentHeartbeat(identity, input, "l1");
    assert.equal(f.agent().sensorStates[0].state, os === "linux" ? "starting" : "active");
    assert.equal(f.agent().status, os === "linux" ? "attention" : "healthy");
    if (os === "linux") assert.ok(f.agent().healthScore < 100);
  }
});

test("Linux cannot persist Windows session identity under its enrolled platform", async () => {
  const f = fixture(), input = heartbeat(f);
  input.sessionPresence = [{ provider: "windows_scm_wts" }];
  await assert.rejects(f.load("src/services/agent-control-plane/heartbeat.service.ts").processAgentHeartbeat(identity, input, "l1"), (error) => error.code === "VALIDATION_FAILED");
  assert.equal(f.heartbeat(), undefined);
  assert.equal(f.receipts.length, 0);
});

test("Linux policy projection is masked before authority digest, and Windows policy is not modified", async () => {
  for (const os of ["linux", "windows"]) {
    const f = fixture(os), original = policy(); f.setPolicy(original);
    const result = await f.load("src/services/agent-control-plane/policy.service.ts").getAgentPolicy(identity);
    assert.equal(result.capabilities.safeCommands, os === "windows");
    assert.equal(result.dashboardControls.allowCollectSnapshot, os === "windows");
    assert.equal(result.capabilities.registryActivity, os === "windows");
    assert.equal(result.authority.policySha256, f.load("src/lib/agents/policy-authority.ts").policyPayloadSha256(result));
    assert.equal(original.capabilities.safeCommands, true);
  }
});

test("Linux telemetry intake preserves identity metadata and rejects mismatched identity or scope before ingestion", async () => {
  const f = fixture();
  const base = { ...scope, eventId: "evt_l1_process_fixture", schemaVersion: "1.1", deviceId: identity.deviceId, occurredAt: f.at,
    source: "insideer-eye-endpoint-agent", eventType: "process_start", severity: "informational", privacyClassification: "operational", truthState: "partial", correlationId: "corr_l1_fixture", confidence: 90,
    process: { name: "fixture", pid: 8120 }, metadata: { providerIdentity: "LINUX_AGENT", provider: "linux_procfs_reconciliation", processInstanceIdentity: { schemaVersion: "2.0", platform: "linux", provider: "linux_procfs", pid: 8120,
      bootIdentity: "12345678-1234-1234-1234-123456789abc", startIdentity: { kind: "proc_start_ticks", value: "18446744073709551615" } } } };
  const batch = { schemaVersion: "1.0", batchId: "batch_l1_fixture", observedAt: f.at, events: [base] };
  const { ingestAgentEventBatch } = f.load("src/services/agent-control-plane/telemetry.service.ts");
  assert.equal((await ingestAgentEventBatch(identity, batch)).accepted, 1);
  assert.deepEqual(f.ingested[0].metadata.processInstanceIdentity, base.metadata.processInstanceIdentity);
  const invalid = structuredClone(base); delete invalid.metadata.processInstanceIdentity.bootIdentity;
  const result = await ingestAgentEventBatch(identity, { ...batch, events: [invalid, { ...base, organizationId: "other_org" }, { ...base, eventType: "clipboard_activity" }] });
  assert.equal(result.accepted, 0); assert.equal(result.rejected, 3);
  assert.equal(f.ingested.length, 1);
});

test("Linux health requires recent supported provider proof, not just HTTP/receipt success", () => {
  const f = fixture(), input = heartbeat(f);
  const { calculateAgentStatus } = f.load("src/lib/agents/status.ts");
  f.agent().sensorStates = input.sensors;
  assert.equal(calculateAgentStatus(f.agent()), "healthy");
  f.agent().sensorStates[0].lastObservedAt = new Date(Date.now() - 300000).toISOString();
  assert.equal(calculateAgentStatus(f.agent()), "attention");
});

test("Agent Detail projects Linux policy/privacy honestly without altering Windows fields", async () => {
  for (const os of ["linux", "windows"]) {
    const f = fixture(os), input = heartbeat(f); f.agent().sensorStates = input.sensors;
    const result = await f.load("src/services/agent-control-plane/fleet.service.ts").getAgentDetail(scope, identity.agentId);
    assert.equal(result.policy.capabilities.safeCommands, os === "windows");
    assert.equal(result.privacyReceipt.collected.some((label) => label.includes("USB")), os === "windows");
  }
});
