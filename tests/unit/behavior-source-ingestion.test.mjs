import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";

const file = (name) => fileURLToPath(new URL("../../src/" + name, import.meta.url));
const scope = { tenantId: "controlled-t", organizationId: "controlled-o", environmentId: "controlled-e" };
const identity = {
  ...scope,
  agentId: "controlled-agent",
  deviceId: "controlled-device",
  credentialId: "controlled-credential",
  keyId: "controlled-key",
  status: "enabled",
  providerMode: "postgres",
};
const userId = "controlled-directory-user";
const operator = {
  ...scope,
  id: "controlled-manager",
  role: "it_admin",
  name: "Controlled fixture",
  email: "fixture@insideer.invalid",
};
const startUtc = "2026-12-05T12:00:00Z",
  endUtc = "2026-12-05T12:00:30Z";
const keyOf = (event) => JSON.stringify([event.tenantId, event.organizationId, event.environmentId, event.eventId]);
const matchesScope = (event, values) =>
  [event.tenantId, event.organizationId, event.environmentId].every((value, index) => value === values[index]);

// Constructed 30-second, partial receipts with unknown native loss. These are not collected native/model/full-day evidence.
function receipt(extra = {}) {
  return {
    contract: "behavior-source-coverage-v1",
    provider: "linux_audit_behavior_v1",
    category: "logon_events",
    localActor: "controlled-loginuid",
    scopeHash: "a".repeat(64),
    generation: "12345678-1234-1234-1234-123456789012:controlled-boot",
    sequence: 0,
    previousHash: null,
    startUtc,
    endUtc,
    monotonicDurationMs: 30000,
    state: "partial",
    nativeLost: null,
    dropped: 0,
    unresolvedActors: 0,
    clockDiscontinuities: 0,
    evidenceIds: ["controlled-action-proof"],
    ...extra,
  };
}
function coverageEvent(extra = {}) {
  return {
    ...scope,
    eventId: "controlled-coverage-event",
    schemaVersion: "1.0",
    transportSequence: 42,
    deviceId: identity.deviceId,
    userId: "controlled-loginuid",
    occurredAt: endUtc,
    source: "insideer-eye-endpoint-agent",
    eventType: "behavior_coverage_report",
    severity: "informational",
    privacyClassification: "operational",
    truthState: "partial",
    correlationId: "controlled-correlation",
    confidence: 100,
    metadata: { fixtureOnly: true, behaviorCoverage: receipt() },
    ...extra,
  };
}
function batch(event) {
  return { schemaVersion: "1.0", batchId: "controlled-batch", observedAt: endUtc, events: [event] };
}
function proofEvent(extra = {}) {
  return {
    ...coverageEvent(),
    eventId: "controlled-action-proof",
    eventType: "session_logon",
    metadata: { fixtureOnly: true, actorKind: "user", actorAttribution: "kernel_audit_loginuid" },
    ...extra,
  };
}
function fixture({
  platform = "linux",
  projectionFailures = 0,
  bound = true,
  role = "it_admin",
  signedIn = true,
  activeUser = true,
} = {}) {
  const events = new Map(),
    ledger = new Map(),
    coverage = new Map();
  const log = {
    inserts: [],
    created: [],
    claims: [],
    processing: [],
    audits: [],
    projectionInputs: [],
    coverageAttempts: [],
    bindingWrites: [],
    permissions: [],
    sql: [],
    agentUpdates: [],
  };
  const bindings = bound
    ? [
        {
          ...scope,
          device_id: identity.deviceId,
          local_actor: "controlled-loginuid",
          user_id: userId,
          source_proof_event_id: "controlled-action-proof",
        },
      ]
    : [];
  async function sql(strings, ...values) {
    const query = strings.join("?").replace(/\s+/g, " ").trim();
    log.sql.push({ query, values });
    if (query.startsWith("select set_config(")) return [];
    assert.deepEqual(values.slice(0, 3), Object.values(scope), "SQL must retain the authenticated scope");
    if (query.startsWith("select user_id from behavior_actor_bindings")) {
      return bindings.filter(
        (binding) =>
          binding.device_id === values[3] && binding.local_actor === values[4] && binding.source_proof_event_id,
      );
    }
    if (query.startsWith("insert into behavior_coverage_evidence")) {
      const record = values.at(-1);
      log.coverageAttempts.push(record);
      if (projectionFailures > 0) {
        projectionFailures--;
        throw new Error("CONTROLLED_PROJECTION_STORAGE_FAILURE");
      }
      const key = JSON.stringify(values.slice(0, 4));
      if (coverage.has(key)) assert.match(query, /on conflict do nothing$/);
      else coverage.set(key, structuredClone(record));
      return [];
    }
    if (query.startsWith("select record from telemetry_events")) {
      const scoped = [...events.values()].filter((event) => matchesScope(event, values));
      return scoped
        .filter((event) =>
          query.includes("interval '32 days'")
            ? event.deviceId === values[3] &&
              event.userId === values[4] &&
              event.eventType === "behavior_coverage_report"
            : event.eventId === values[3],
        )
        .map((record) => ({ record }));
    }
    if (query.startsWith("select id from iam_users")) {
      assert.match(query, /and active$/);
      return activeUser && values[3] === userId ? [{ id: userId }] : [];
    }
    if (query.startsWith("select user_id,source_proof_event_id from behavior_actor_bindings"))
      return bindings.filter((binding) => binding.device_id === values[3] && binding.local_actor === values[4]);
    if (query.startsWith("insert into behavior_actor_bindings")) {
      const binding = {
        ...scope,
        device_id: values[3],
        local_actor: values[4],
        user_id: values[5],
        verified_by: values[6],
        source_proof_event_id: values[7],
      };
      log.bindingWrites.push(binding);
      bindings.push(binding);
      return [];
    }
    throw new Error("Unexpected fixture SQL: " + query);
  }
  sql.json = (value) => structuredClone(value);
  sql.begin = async (work) => work(sql);
  function seed(event, state = "processed") {
    const stored = { ...structuredClone(event), ingestedAt: endUtc };
    events.set(keyOf(stored), stored);
    ledger.set(keyOf(stored), { state });
    return stored;
  }
  const repository = {
    insertTelemetryEvent: async (candidate) => {
      log.inserts.push(candidate);
      const key = keyOf(candidate),
        existing = events.get(key);
      if (existing) return { created: false, event: existing };
      const stored = structuredClone(candidate);
      events.set(key, stored);
      ledger.set(key, { state: "pending" });
      log.created.push(stored);
      return { created: true, event: stored };
    },
    getTelemetryProcessingState: async (event) => ledger.get(keyOf(event)),
    claimTelemetryProcessing: async (event, eventId, options) => {
      assert.equal(eventId, event.eventId);
      log.claims.push(eventId);
      ledger.set(keyOf(event), { state: "processing", token: options.token });
      return { acquired: true };
    },
    renewTelemetryProcessingLease: async (event, _id, options) => ({
      renewed: ledger.get(keyOf(event))?.token === options.token,
    }),
    markTelemetryProcessingSucceeded: async (event, _id, options) => {
      assert.equal(ledger.get(keyOf(event))?.token, options.token);
      ledger.set(keyOf(event), { state: "processed" });
      return { updated: true };
    },
    markTelemetryProcessingRetryableFailure: async () => {
      throw new Error("Unexpected downstream processing failure");
    },
    createDetection: async () => {
      throw new Error("Unexpected detection write");
    },
    createRiskAssessment: async () => {},
    getLatestDeviceTelemetryEvent: async (s, deviceId) => {
      assert.deepEqual(s, identity);
      return (
        [...events.values()]
          .filter((event) => matchesScope(event, Object.values(scope)) && event.deviceId === deviceId)
          .at(-1) ?? null
      );
    },
  };
  const agent = {
    ...scope,
    id: identity.agentId,
    deviceId: identity.deviceId,
    os: platform,
    enabled: true,
    owner: "controlled-unassigned-owner",
    version: "0.0.0",
    latestVersion: "0.0.0",
    sensorStates: [],
    policyState: "acknowledged",
    queuedTelemetryEvents: 0,
  };
  const rbac = load(file("config/rbac.ts"));
  const forbidden = async () => {
    throw new Error("Runtime/model work is forbidden in this fixture");
  };
  const mocks = {
    "@/lib/agents/config": {
      getAgentControlPlaneConfig: () => ({
        eventBatchMaximum: 100,
        heartbeatOfflineSeconds: 120,
        heartbeatHealthySeconds: 30,
      }),
    },
    "@/repositories/agent-control-plane.repository.factory": {
      getAgentControlPlaneRepository: () => ({
        getAgent: async (s, id) => {
          assert.deepEqual(s, identity);
          assert.equal(id, identity.agentId);
          return agent;
        },
        getAgentByDeviceId: async (s, id) => {
          assert.deepEqual(s, scope);
          return id === identity.deviceId ? agent : null;
        },
        updateAgent: async (updated) => log.agentUpdates.push(updated),
      }),
    },
    "@/repositories/insider-risk.repository.factory": { getInsiderRiskRepository: () => repository },
    "@/repositories/postgres-insider-risk/client": { getPostgresClient: () => sql },
    "@/services/insider-risk/rule-engine": {
      evaluateDeterministicRules: (event) => {
        log.processing.push(event);
        return [];
      },
    },
    "@/services/insider-risk/risk-engine": { calculateExplainableRisk: () => ({ id: "controlled-unused-risk" }) },
    "@/services/insider-risk/incident-orchestrator": { createIncidentFromEvent: async () => null },
    "@/services/insider-risk/audit.service": { recordSecurityAuditEvent: async (entry) => log.audits.push(entry) },
    "@/services/file-policy.service": { evaluateFilePoliciesForTelemetry: async () => [] },
    "@/lib/auth/session": {
      getCurrentAuthSession: async () =>
        signedIn
          ? {
              user: { ...operator, role },
              session: { authenticationMethod: "local", mfaAuthenticated: false },
            }
          : null,
    },
    "@/config/rbac": {
      ...rbac,
      hasPermission: (r, permission) => {
        log.permissions.push(permission);
        return rbac.hasPermission(r, permission);
      },
    },
    "@/config/tenant-defaults": { CONTROL_PLANE_ENVIRONMENTS: [], DEFAULT_ENTITY_SCOPE: scope },
    "@/lib/api/service-account-auth": { authenticateServiceAccountRequest: async () => null },
    "@/services/iam/authorization.service": {
      iamAuthorizationMode: () => "LEGACY",
      enforcementAllows: (_mode, legacy) => legacy,
    },
    "@/services/behavior-intelligence.service": {
      getBehaviorWorkspace: forbidden,
      prepareBehaviorDay: forbidden,
      executeBehaviorJob: forbidden,
    },
    "@/repositories/behavior-intelligence.repository": { appendBehaviorReview: forbidden },
  };
  const sources = load(file("repositories/behavior-source.repository.ts"), mocks);
  mocks["@/repositories/behavior-source.repository"] = {
    ...sources,
    persistBehaviorCoverage: async (event, os) => {
      log.projectionInputs.push(event);
      return sources.persistBehaviorCoverage(event, os);
    },
  };
  const { ingestAgentEventBatch } = load(file("services/agent-control-plane/telemetry.service.ts"), mocks);
  return {
    events,
    ledger,
    coverage,
    bindings,
    log,
    seed,
    ingest: (input) => ingestAgentEventBatch(identity, input),
    route: () => load(file("app/api/behavior-intelligence/route.ts"), mocks),
  };
}
function assertCounts(result, accepted, duplicates, rejected, retryable) {
  assert.deepEqual(
    [result.accepted, result.duplicates, result.rejected, result.retryable],
    [accepted, duplicates, rejected, retryable],
  );
}
async function assertPermanent(event, options, code = "BEHAVIOR_COVERAGE_INVALID") {
  const f = fixture(options),
    result = await f.ingest(batch(event));
  assertCounts(result, 0, 0, 1, 0);
  assert.deepEqual(
    result.outcomes.map(({ eventId, transportSequence, disposition, code }) => ({
      eventId,
      transportSequence,
      disposition,
      code,
    })),
    [
      {
        eventId: event.eventId,
        transportSequence: event.transportSequence,
        disposition: "permanent_rejection",
        code,
      },
    ],
  );
  assert.equal(result.errors[0].disposition, "quarantine");
  assert.equal(f.log.inserts.length, 0, "invalid input must never reach raw telemetry insertion");
  assert.equal(f.events.size, 0);
  assert.equal(f.log.projectionInputs.length, 0);
  assert.equal(f.log.sql.length, 0);
  assert.equal(f.log.processing.length, 0);
  assert.equal(f.log.agentUpdates.length, 0);
}
test("controlled partial receipt traverses actual batch ingestion, stored-event processing and SQL coverage projection", async () => {
  const f = fixture(),
    event = coverageEvent(),
    result = await f.ingest(batch(event));
  assertCounts(result, 1, 0, 0, 0);
  assert.deepEqual(result.outcomes, [{ eventId: event.eventId, transportSequence: 42, disposition: "accepted" }]);
  assert.equal(f.log.created.length, 1);
  assert.equal(f.log.processing.length, 1);
  assert.strictEqual(f.log.projectionInputs[0], f.events.get(keyOf(event)));
  assert.deepEqual([...f.coverage.values()][0].receipt, receipt());
  assert.equal([...f.coverage.values()][0].userId, userId);
  assert.deepEqual(
    f.log.sql.slice(0, 3).map(({ values }) => values),
    [[scope.tenantId], [scope.organizationId], [scope.environmentId]],
  );
  assert.equal(f.log.agentUpdates[0].owner, "controlled-unassigned-owner", "a receipt cannot infer device ownership");
});
for (const [name, extra] of [
  ["unknown loss on a complete interval", { state: "complete", nativeLost: null }],
  ["native loss on a complete interval", { state: "complete", nativeLost: 1 }],
  ["drops on a complete interval", { state: "complete", nativeLost: 0, dropped: 1 }],
  ["clock discontinuity on a complete interval", { state: "complete", nativeLost: 0, clockDiscontinuities: 1 }],
  ["invalid chain", { sequence: 1 }],
  ["empty interval", { endUtc: startUtc }],
  ["future interval", { endUtc: "9999-12-31T00:00:00Z" }],
  ["unknown contract field", { unsupportedField: true }],
  ["too many proof references", { evidenceIds: Array(129).fill("controlled-proof") }],
])
  test("invalid coverage is quarantined before insert: " + name, async () => {
    await assertPermanent(coverageEvent({ metadata: { behaviorCoverage: receipt(extra) } }));
  });
test("authenticated platform mismatch is permanent before insert", async () => {
  await assertPermanent(coverageEvent(), { platform: "windows" });
});
test("receipt actor mismatch is permanent before insert", async () => {
  await assertPermanent(coverageEvent({ userId: "other-controlled-actor" }));
});
for (const field of ["tenantId", "organizationId", "environmentId", "deviceId"])
  test("authenticated scope mismatch is permanent before insert: " + field, async () => {
    await assertPermanent(coverageEvent({ [field]: "foreign-controlled-scope" }), {}, "EVENT_SCOPE_MISMATCH");
  });
for (const extra of [
  { truthState: "delayed" },
  { truthState: "simulated", simulatedScenarioId: "controlled-simulation" },
])
  test("non-native truth cannot project coverage: " + extra.truthState, async () => {
    await assertPermanent(coverageEvent(extra));
  });
test("tampered duplicate projects only the authoritative stored event and receipt", async () => {
  const f = fixture(),
    original = coverageEvent(),
    stored = f.seed(original);
  const forged = receipt({
    localActor: "tampered-controlled-actor",
    category: "file_events",
    scopeHash: "b".repeat(64),
    generation: "12345678-1234-1234-1234-123456789012:tampered-boot",
    evidenceIds: ["tampered-proof"],
    state: "complete",
    nativeLost: 0,
  });
  const incoming = coverageEvent({
    userId: forged.localActor,
    metadata: {
      behaviorCoverage: forged,
      nativeCoverageProof: {
        contract: "linux-native-source-proof-v1",
        sourceBatchSha256: "b".repeat(64),
        generation: forged.generation,
        scopeHash: forged.scopeHash,
        auditDeliveryProven: true,
        dispatcherKnown: true,
        dispatcherLost: 0,
        dispatcherDropped: 0,
        auditKernelLost: 0,
        barrierStart:
          "audit:12345678-1234-1234-1234-123456789012:" + (Date.parse(forged.startUtc) / 1000).toFixed(3) + ":1",
        barrierEnd:
          "audit:12345678-1234-1234-1234-123456789012:" + (Date.parse(forged.endUtc) / 1000).toFixed(3) + ":2",
        fileKnown: true,
        fileLost: 0,
        fileDropped: 0,
        fileUnsupported: 0,
        usbKnown: true,
        usbLost: 0,
        usbUnresolved: 0,
      },
    },
  });
  const result = await f.ingest(batch(incoming));
  assertCounts(result, 0, 1, 0, 0);
  assert.equal(result.outcomes[0].disposition, "duplicate");
  assert.equal(f.log.inserts[0].userId, forged.localActor, "tampered payload reached duplicate storage lookup");
  assert.strictEqual(f.log.projectionInputs[0], stored);
  assert.deepEqual([...f.coverage.values()][0].receipt, original.metadata.behaviorCoverage);
  assert.equal([...f.coverage.values()][0].category, "logon_events");
  assert.equal([...f.coverage.values()][0].state, "partial");
  assert.equal(f.events.size, 1);
  assert.equal(f.log.created.length, 0);
  assert.equal(f.log.processing.length, 0);
  assert.deepEqual(stored, { ...original, ingestedAt: endUtc });
});
test("projection failure is retryable and replay of the retained batch repairs a stored duplicate without another processing pass", async () => {
  const f = fixture({ projectionFailures: 1 });
  // Re-deliver this same retained payload; no collector, source producer or model is called by the fixture.
  const retainedBatch = batch(coverageEvent());
  const failed = await f.ingest(retainedBatch);
  assertCounts(failed, 0, 0, 1, 1);
  assert.equal(failed.outcomes[0].disposition, "retryable_failure");
  assert.equal(failed.outcomes[0].code, "PROCESSING_RETRYABLE");
  assert.equal(failed.errors[0].disposition, "retry");
  const stored = f.events.get(keyOf(retainedBatch.events[0]));
  assert.equal(f.ledger.get(keyOf(stored)).state, "processed");
  assert.equal(f.coverage.size, 0);
  const repaired = await f.ingest(retainedBatch);
  assertCounts(repaired, 0, 1, 0, 0);
  assert.equal(repaired.outcomes[0].disposition, "duplicate");
  assert.equal(f.coverage.size, 1);
  assert.deepEqual([...f.coverage.values()][0].receipt, receipt());
  assert.ok(f.log.projectionInputs.every((event) => event === stored));
  assert.equal(f.log.coverageAttempts.length, 2);
  assert.equal(f.log.inserts.length, 2);
  assert.equal(f.log.created.length, 1);
  assert.equal(f.log.claims.length, 1);
  assert.equal(f.log.processing.length, 1, "stored terminal processing must not repeat during projection repair");
  assert.deepEqual(
    f.log.audits.map((entry) => entry.type),
    ["telemetry.ingested", "telemetry.duplicate_ignored"],
  );
  assertCounts(await f.ingest(retainedBatch), 0, 1, 0, 0);
  assert.equal(f.coverage.size, 1, "repair replay remains idempotent");
  assert.equal(f.log.created.length, 1);
  assert.equal(f.log.processing.length, 1);
});
function bindBody(extra = {}) {
  return {
    operation: "bind",
    deviceId: identity.deviceId,
    localActor: "controlled-loginuid",
    userId,
    proofEventId: "controlled-action-proof",
    ...extra,
  };
}
function request(body) {
  return new Request("http://127.0.0.1/api/behavior-intelligence", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://127.0.0.1", "sec-fetch-site": "same-origin" },
    body: JSON.stringify(body),
  });
}
for (const platform of ["linux", "windows"])
  test("actual bind route accepts users.manage and actual stored OS proof: " + platform, async () => {
    const f = fixture({ bound: false, platform });
    const actor = platform === "windows" ? "windows-sid-sha256:" + "a".repeat(64) : "controlled-loginuid";
    const proof =
      platform === "windows"
        ? proofEvent({
            eventType: "file_write_access",
            userId: actor,
            metadata: {
              actorKind: "security_principal",
              actorAttribution: "native_audit_subject_sid",
              auditEventId: 4663,
            },
          })
        : proofEvent();
    f.seed(proof);
    const response = await f.route().POST(request(bindBody({ localActor: actor })));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, {
      deviceId: identity.deviceId,
      userId,
      proofEventId: "controlled-action-proof",
    });
    assert.deepEqual(f.log.permissions, ["users.manage"]);
    assert.deepEqual(f.log.bindingWrites, [
      {
        ...scope,
        device_id: identity.deviceId,
        local_actor: actor,
        user_id: userId,
        verified_by: operator.id,
        source_proof_event_id: "controlled-action-proof",
      },
    ]);
  });
for (const platform of ["windows", "macos"])
  test("bind refuses a Linux proof on an incompatible registered platform: " + platform, async () => {
    const f = fixture({ bound: false, platform });
    f.seed(proofEvent());
    const response = await f.route().POST(request(bindBody()));
    assert.notEqual(response.status, 200);
    assert.equal(f.log.bindingWrites.length, 0);
  });
for (const [name, options, expected] of [
  ["no authenticated session", { signedIn: false }, 401],
  ["analyst has detections.manage but lacks users.manage", { role: "soc_analyst" }, 403],
])
  test("actual bind route denies " + name, async () => {
    const f = fixture({ bound: false, ...options });
    f.seed(proofEvent());
    const response = await f.route().POST(request(bindBody()));
    assert.equal(response.status, expected);
    assert.equal(f.log.sql.length, 0);
    assert.equal(f.log.bindingWrites.length, 0);
    if (expected === 403) assert.deepEqual(f.log.permissions, ["users.manage"]);
  });
test("actual bind route requires proofEventId before any storage access", async () => {
  const f = fixture({ bound: false }),
    body = bindBody();
  delete body.proofEventId;
  assert.equal((await f.route().POST(request(body))).status, 422);
  assert.equal(f.log.sql.length, 0);
  assert.equal(f.log.bindingWrites.length, 0);
});
for (const [name, extra] of [
  ["missing stored proof", null],
  ["foreign tenant", { tenantId: "foreign-t" }],
  ["foreign organization", { organizationId: "foreign-o" }],
  ["foreign environment", { environmentId: "foreign-e" }],
  ["foreign device", { deviceId: "foreign-device" }],
  ["different actor", { userId: "other-actor" }],
  ["unqualified attribution", { metadata: { actorKind: "user", actorAttribution: "foreground_context_only" } }],
  ["service actor", { metadata: { actorKind: "service", actorAttribution: "native_security_token" } }],
])
  test("actual bind route refuses unqualified proof: " + name, async () => {
    const f = fixture({ bound: false });
    if (extra) f.seed(proofEvent(extra));
    const response = await f.route().POST(request(bindBody()));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.message, "BEHAVIOR_ACTOR_SOURCE_PROOF_REQUIRED");
    assert.equal(f.log.bindingWrites.length, 0);
  });
test("actual bind route rejects an inactive directory target after validating source proof", async () => {
  const f = fixture({ bound: false, activeUser: false });
  f.seed(proofEvent());
  const response = await f.route().POST(request(bindBody()));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.message, "BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND");
  assert.equal(f.log.bindingWrites.length, 0);
});

function controlledComplete(extra = {}) {
  const r = receipt({ state: "complete", nativeLost: 0, ...extra });
  const p = {
    contract: "linux-native-source-proof-v1",
    sourceBatchSha256: "b".repeat(64),
    generation: r.generation,
    scopeHash: r.scopeHash,
    auditDeliveryProven: true,
    dispatcherKnown: true,
    dispatcherLost: 0,
    dispatcherDropped: 0,
    auditKernelLost: 0,
    barrierStart: "audit:12345678-1234-1234-1234-123456789012:" + (Date.parse(r.startUtc) / 1000).toFixed(3) + ":1",
    barrierEnd: "audit:12345678-1234-1234-1234-123456789012:" + (Date.parse(r.endUtc) / 1000).toFixed(3) + ":2",
    fileKnown: true,
    fileLost: 0,
    fileDropped: 0,
    fileUnsupported: 0,
    usbKnown: true,
    usbLost: 0,
    usbUnresolved: 0,
  };
  return coverageEvent({ metadata: { fixtureOnly: true, behaviorCoverage: r, nativeCoverageProof: p } });
}
test("complete source receipts retain the actual delivery proof at projection", async () => {
  const f = fixture();
  const e = controlledComplete();
  const result = await f.ingest(batch(e));
  assertCounts(result, 1, 0, 0, 0);
  assert.deepEqual([...f.coverage.values()][0].sourceProof, e.metadata.nativeCoverageProof);
});
for (const [name, change] of [
  ["missing", null],
  ["malformed", {}],
  ["unknown dispatcher", { dispatcherKnown: false }],
  ["missing completed file provider", { fileKnown: false }],
  ["marker unrelated to window", { barrierEnd: "audit:12345678-1234-1234-1234-123456789012:1.000:2" }],
])
  test("complete source coverage rejects " + name + " proof before insert", async () => {
    const e = controlledComplete({ category: "file_events" });
    e.metadata.nativeCoverageProof = change === null ? null : { ...e.metadata.nativeCoverageProof, ...change };
    if (name === "malformed") e.metadata.nativeCoverageProof = {};
    await assertPermanent(e);
  });
