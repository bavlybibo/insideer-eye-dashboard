import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";
const root = new URL("../../", import.meta.url);
const path = (name) => fileURLToPath(new URL(name, root));
const scope = { tenantId: "t", organizationId: "o", environmentId: "e" };
function record(os = "linux") {
  return {
    ...scope,
    id: "agent_fixture",
    agentId: "agent_fixture",
    deviceId: "device_fixture",
    enrollmentId: "enr_fixture",
    os,
    architecture: "x64",
    enabled: true,
    capabilities: ["health"],
    sensorStates: [{ id: "health", supported: true, state: "active" }],
    version: os === "linux" ? "0.38.0" : "0.20.0-beta.5",
    latestVersion: "0.20.0-beta.5",
    status: "healthy",
    policyState: "acknowledged",
    integrityState: "verified",
    telemetryState: "not_available",
    lastHeartbeatAt: new Date().toISOString(),
  };
}
function services(agents) {
  const writes = [],
    heartbeats = [];
  const repo = {
    providerMode: "postgres",
    listAgents: async () => agents,
    getAgent: async () => agents[0],
    updateAgent: async (v) => writes.push(v),
    insertHeartbeat: async (v) => {
      heartbeats.push(v);
      return { created: true };
    },
    insertAuthorityReceipt: async () => {},
    findEnrollmentById: async () => null,
    listCommands: async () => [],
    listHeartbeats: async () => [],
    listCommandEvents: async () => [],
    getPolicy: async () => ({}),
  };
  const mocks = {
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repo },
    "@/repositories/insider-risk.repository.factory": {
      getInsiderRiskRepository: () => ({
        getLatestDeviceTelemetryEvent: async () => null,
        listTelemetryEventsForDevice: async (context, deviceId, query) => {
          assert.deepEqual(context, scope);
          assert.equal(deviceId, agents[0].deviceId);
          assert.equal(query.page, 1);
          assert.ok(query.eventTypes.includes("file_read"));
          return { events: [], total: 0, page: query.page, pageSize: query.pageSize };
        },
      }),
    },
    "@/services/agent-control-plane/audit": { auditAgentControlPlaneEvent: async () => {} },
    "@/services/agent-control-plane/enrollment.service": { listAgentEnrollments: async () => [] },
  };
  return { writes, heartbeats, repo, mocks };
}
function input(capabilities = ["health"]) {
  return {
    heartbeatId: "heartbeat_fixture",
    agent: { version: "0.38.0", capabilities },
    resources: {},
    policy: { id: "p", version: "1", state: "acknowledged" },
    sensors: [{ id: "health", supported: true, state: "active" }],
    clock: { skewSeconds: 0 },
    integrity: { state: "verified" },
    telemetry: { queueDepth: 0 },
  };
}

test("actual heartbeat derives Linux target from enrolled OS", async () => {
  const s = services([record()]);
  await load(path("src/services/agent-control-plane/heartbeat.service.ts"), s.mocks).processAgentHeartbeat(
    { ...scope, agentId: "agent_fixture", deviceId: "device_fixture" },
    input(),
    "corr",
  );
  assert.equal(s.writes[0].latestVersion, "0.38.0");
  assert.equal(s.writes[0].os, "linux");
});
test("fleet read repairs target-only Linux metadata without inventing telemetry", async () => {
  const s = services([record()]);
  const agents = await load(path("src/services/agent-control-plane/fleet.service.ts"), s.mocks).listManagedAgents(
    scope,
  );
  assert.equal(agents[0].latestVersion, "0.38.0");
  assert.equal(agents[0].telemetryState, "not_available");
  assert.equal(s.writes.length, 1);
});
test("detail projects Linux target and mixed fleet exposes platform targets", async () => {
  const s = services([record(), record("windows")]);
  const fleet = load(path("src/services/agent-control-plane/fleet.service.ts"), s.mocks);
  assert.equal((await fleet.getAgentDetail(scope, "agent_fixture")).agent.latestVersion, "0.38.0");
  const workspace = await fleet.getAgentWorkspace(scope);
  assert.deepEqual(workspace.summary.latestStableVersions, { windows: "0.20.0-beta.5", linux: "0.38.0" });
  assert.equal(workspace.summary.latestStableVersion, "0.20.0-beta.5");
  assert.deepEqual(workspace.enrollment.supportedOs, ["windows", "linux"]);
});
test("production enrollment offers a managed policy accepted by the standard Windows service", async () => {
  const previous = process.env.INSIDEER_ENVIRONMENT;
  try {
    process.env.INSIDEER_ENVIRONMENT = "production";
    const s = services([record("windows")]);
    const fleet = load(path("src/services/agent-control-plane/fleet.service.ts"), s.mocks);
    const { enrollment } = await fleet.getAgentWorkspace(scope);
    assert.equal(enrollment.defaultPolicyId, "policy_managed");
    assert.deepEqual(enrollment.policies.map((policy) => policy.id), [enrollment.defaultPolicyId]);
  } finally {
    if (previous === undefined) delete process.env.INSIDEER_ENVIRONMENT;
    else process.env.INSIDEER_ENVIRONMENT = previous;
  }
});
test("Linux-only summary uses Linux target; Windows target remains unchanged", async () => {
  for (const os of ["linux", "windows"]) {
    const s = services([record(os)]);
    const workspace = await load(path("src/services/agent-control-plane/fleet.service.ts"), s.mocks).getAgentWorkspace(
      scope,
    );
    assert.equal(workspace.summary.latestStableVersion, os === "linux" ? "0.38.0" : "0.20.0-beta.5");
  }
});
test("native Linux provider metadata is bounded and accepted by the actual schema", () => {
  const schema = load(path("src/schemas/agent-control-plane.schema.ts"));
  for (const capability of [
    "linux_local_rules_v2",
    "linux_inotify_file_activity_v1",
    "linux_persistence_activity_v1",
    "linux_pidfd_response_v1",
  ]) {
    assert.equal(schema.agentCapabilityIdSchema.parse(capability), capability);
  }
  assert.throws(() => schema.agentCapabilityIdSchema.parse("linux_arbitrary_provider"));
});
test("Windows cannot claim Linux native providers before any heartbeat write", async () => {
  const s = services([record("windows")]);
  await assert.rejects(
    () =>
      load(path("src/services/agent-control-plane/heartbeat.service.ts"), s.mocks).processAgentHeartbeat(
        { ...scope, agentId: "agent_fixture", deviceId: "device_fixture" },
        input(["health", "linux_pidfd_response_v1"]),
        "corr",
      ),
    (error) => error.code === "CAPABILITY_PLATFORM_MISMATCH",
  );
  assert.equal(s.heartbeats.length, 0);
  assert.equal(s.writes.length, 0);
});
test("Linux cannot claim Windows Registry Activity before any heartbeat write", async () => {
  const s = services([record()]);
  await assert.rejects(
    () =>
      load(path("src/services/agent-control-plane/heartbeat.service.ts"), s.mocks).processAgentHeartbeat(
        { ...scope, agentId: "agent_fixture", deviceId: "device_fixture" },
        input(["health", "registry_activity"]),
        "corr",
      ),
    (error) => error.code === "CAPABILITY_PLATFORM_MISMATCH",
  );
  assert.equal(s.heartbeats.length, 0);
});
test("Linux bootstrap uses the existing CLI without exposing a token", () => {
  const shared = load(path("src/services/agent-control-plane/shared.ts"));
  const command = shared.createBootstrapCommand({ id: "enr_fixture", os: "linux" });
  assert.match(command, /--config .* enroll --enrollment-id 'enr_fixture'/);
  assert.doesNotMatch(command, /powershell|EnrollmentToken|--token/i);
  assert.match(shared.createBootstrapCommand({ id: "enr_fixture", os: "windows" }), /ENROLL-WINDOWS-AGENT\.ps1/);
});

function exchangeFixture(os, capabilities = ["health"], requestedOs = os) {
  const captured = [],
    issued = [];
  const enrollment = {
    ...scope,
    id: "enr_fixture",
    hostname: "Unit Fixture",
    os,
    architecture: "x64",
    state: "contract_generated",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    tokenHash: "fixture_hash",
    policyId: "p",
  };
  const repo = {
    findEnrollmentById: async () => enrollment,
    getAgentByDeviceId: async () => null,
    consumeEnrollmentAndCreateAgent: async (value) => captured.push(value),
  };
  const service = load(path("src/services/agent-control-plane/enrollment.service.ts"), {
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repo },
    "@/services/agent-control-plane/audit": { auditAgentControlPlaneEvent: async () => {} },
    "@/lib/agents/secrets": {
      verifyOpaqueSecret: () => true,
      hashOpaqueSecret: () => "fixture_hash",
      createAgentCredential: () => {
        issued.push(true);
        return { keyId: "unit_key", secret: "unit_secret", credential: "unit_credential", prefix: "unit" };
      },
    },
  });
  return {
    captured,
    issued,
    exchange: (peer = { fingerprintSha256: "a".repeat(64) }, hostname = "unit fixture") =>
      service.exchangeAgentEnrollment(
        {
          schemaVersion: "1.0",
          enrollmentId: "enr_fixture",
          enrollmentToken: "unit_only",
          device: { deviceId: "device_fixture", hostname, os: requestedOs, architecture: "x64" },
          agent: { version: os === "linux" ? "0.38.0" : "0.20.0-beta.5", channel: "preview", capabilities },
          observedAt: new Date().toISOString(),
        },
        "corr", peer,
      ),
  };
}
test("mTLS enrollment commits the verified leaf with the new identity or fails before token consumption", async () => {
  const previous = process.env.AGENT_AUTH_MODE;
  try {
    process.env.AGENT_AUTH_MODE = "mtls-proxy";
    for (const os of ["windows", "linux"]) {
      const rejected = exchangeFixture(os);
      await assert.rejects(rejected.exchange(null), { code: "AGENT_MTLS_IDENTITY_REQUIRED" });
      await assert.rejects(rejected.exchange({ fingerprintSha256: "invalid" }), { code: "AGENT_MTLS_IDENTITY_REQUIRED" });
      await assert.rejects(rejected.exchange(undefined, "other-host"), { code: "SCOPE_MISMATCH" });
      assert.equal(rejected.issued.length + rejected.captured.length, 0);
      const accepted = exchangeFixture(os);
      await accepted.exchange();
      assert.equal(accepted.captured.length, 1);
      assert.equal(accepted.captured[0].deviceFingerprint, "a".repeat(64));
    }
    process.env.AGENT_AUTH_MODE = "legacy-bearer";
    const bearer = exchangeFixture("linux");
    await bearer.exchange(null);
    assert.equal(bearer.captured[0].deviceFingerprint, undefined);
  } finally {
    if (previous === undefined) delete process.env.AGENT_AUTH_MODE;
    else process.env.AGENT_AUTH_MODE = previous;
  }
});
test("enrollment persists the correct platform target without changing Windows semantics", async () => {
  for (const os of ["windows", "linux"]) {
    const fixture = exchangeFixture(os);
    await fixture.exchange();
    assert.equal(fixture.captured[0].agent.latestVersion, os === "linux" ? "0.38.0" : "0.20.0-beta.5");
    assert.equal(fixture.captured[0].agent.os, os);
    assert.equal(fixture.captured[0].agent.environmentId, scope.environmentId);
  }
});
test("enrollment rejects incompatible provider and OS claims before credential creation", async () => {
  for (const [os, capabilities, requested, code] of [
    ["windows", ["health", "linux_pidfd_response_v1"], "windows", "CAPABILITY_PLATFORM_MISMATCH"],
    ["linux", ["health", "registry_activity"], "linux", "CAPABILITY_PLATFORM_MISMATCH"],
    ["windows", ["health"], "linux", "SCOPE_MISMATCH"],
  ]) {
    const fixture = exchangeFixture(os, capabilities, requested);
    await assert.rejects(fixture.exchange, (error) => error.code === code);
    assert.equal(fixture.issued.length, 0);
    assert.equal(fixture.captured.length, 0);
  }
});
test("platform target configuration stays independent and never selects permission", () => {
  const config = load(path("src/lib/agents/config.ts"));
  const previous = [process.env.AGENT_LATEST_VERSION, process.env.AGENT_LATEST_LINUX_VERSION];
  try {
    process.env.AGENT_LATEST_VERSION = "windows_fixture";
    process.env.AGENT_LATEST_LINUX_VERSION = "linux_fixture";
    assert.equal(config.getAgentTargetVersion("windows"), "windows_fixture");
    assert.equal(config.getAgentTargetVersion("linux"), "linux_fixture");
  } finally {
    for (const [index, name] of ["AGENT_LATEST_VERSION", "AGENT_LATEST_LINUX_VERSION"].entries()) {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    }
  }
});

test("native session evidence accepts the enrolled OS and rejects cross-platform claims before persistence", async () => {
  const schema = load(path("src/schemas/agent-session-presence.schema.ts")).endpointSessionPresenceSchema;
  for (const os of ["windows", "linux"]) {
    const session = {
      schemaVersion: "1.0",
      sessionId: 8,
      userSidHash: "a".repeat(64),
      sessionType: "console",
      connectionState: "active",
      lockState: "unknown",
      lastTransitionAt: new Date().toISOString(),
      observedAt: new Date().toISOString(),
      providerState: "reconciled",
      provider: os === "linux" ? "linux_logind" : "windows_scm_wts",
    };
    assert.equal(schema.safeParse(session).success, true);
    const good = services([record(os)]);
    await load(path("src/services/agent-control-plane/heartbeat.service.ts"), good.mocks).processAgentHeartbeat(
      { ...scope, agentId: "agent_fixture", deviceId: "device_fixture" },
      { ...input(), sessionPresence: [session] },
      "corr",
    );
    assert.equal(good.heartbeats.length, 1);
    const bad = services([record(os)]);
    await assert.rejects(
      load(path("src/services/agent-control-plane/heartbeat.service.ts"), bad.mocks).processAgentHeartbeat(
        { ...scope, agentId: "agent_fixture", deviceId: "device_fixture" },
        {
          ...input(),
          sessionPresence: [{ ...session, provider: os === "linux" ? "windows_scm_wts" : "linux_logind" }],
        },
        "corr",
      ),
      (error) => error.code === "CAPABILITY_PLATFORM_MISMATCH",
    );
    assert.equal(bad.heartbeats.length, 0);
    assert.equal(schema.safeParse({ ...session, provider: "unverified" }).success, false);
  }
});
