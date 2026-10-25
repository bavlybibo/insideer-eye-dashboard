import test from "node:test";
import assert from "node:assert/strict";
import { networkTestContext, record, flow, at, scope } from "../network-sensor-fixtures.mjs";
import { sourceLoader } from "../load-source-module.mjs";

test("N1 operator provisioning requires existing scoped human rights and SERVICE grants; identity cannot be rebound", async () => {
  const c = networkTestContext(), calls = [];
  const { provisionNetworkSensor } = c.load("src/services/network-sensor/provisioning.service.ts");
  const operator = async (permission) => { calls.push(permission); return { ok: true, principalType: "user", user: { id: "operator_fixture" }, scope }; };
  const deps = { authorizeOperator: operator, authorizeMachine: c.authorize, repository: c.repository, configuration: () => ({ enabled: true }), now: () => new Date(at) };
  const input = { sensorId: "sensor_new_fixture", sensorVersion: "0.1.0", principalId: c.registration.principalId, retention: c.registration.retention, maximumRequestsPerMinute: 20 };
  const request = new Request("http://127.0.0.1/internal");
  const result = await provisionNetworkSensor(request, input, deps);
  assert.match(result.token, /^ie_ns_v1\./); assert.equal(result.tokenShownOnce, true);
  assert.deepEqual(calls, ["network.sensor.manage", "service_accounts.manage", "retention.manage"]);
  assert.equal(c.state.audit.at(-1)[5], "user");
  assert.equal(c.state.credentials.size, 2);
  await assert.rejects(() => provisionNetworkSensor(request, input, deps), /identity already exists/);
  await assert.rejects(() => provisionNetworkSensor(request, { ...input, sensorId: "sensor_denied_fixture" }, { ...deps, authorizeOperator: async () => ({ ok: false }) }));
  c.setGrants([]);
  await assert.rejects(() => provisionNetworkSensor(request, { ...input, sensorId: "sensor_denied_fixture" }, deps));
  assert.equal(c.state.sensors.size, 2);
});

test("N1 unfiltered operator reads require scoped evidence permission and never access storage on denial", async () => {
  const permissions = []; let reads = 0;
  const c = networkTestContext({
    "@/lib/network-sensor/config": { networkSensorConfiguration: () => ({ enabled: true }) },
    "@/lib/api/auth": { authorizeApi: async (permission) => { permissions.push(permission); return { ok: permission === "network.view", scope }; } },
    "@/repositories/network-sensor/postgres.repository": { postgresNetworkSensorRepository: { async list() { reads++; return []; } } },
  });
  await assert.rejects(() => c.load("src/services/network-sensor/read.service.ts").readIndependentNetwork(new Request("http://127.0.0.1/internal"), { limit: 20 }));
  assert.deepEqual(permissions, ["network.view", "network.evidence.view"]); assert.equal(reads, 0);
});

test("N1 internal write context cannot reuse a heartbeat authorization for observations", async () => {
  const c = networkTestContext();
  const auth = await c.load("src/services/network-sensor/auth.service.ts").authenticateNetworkRequest(c.request(c.batch()), c.repository, "network.sensor.heartbeat", new Date(at), c.authorize);
  await assert.rejects(() => c.load("src/services/network-sensor/ingest.service.ts").ingestNetworkBatch(c.repository, auth, c.batch(), new Date(at)), /permission does not match/);
  assert.equal(c.state.writes, 0);
});

test("N1 admission bounds concurrent body/auth work and releases capacity idempotently", () => {
  const admit = networkTestContext().load("src/lib/network-sensor/admission.ts").networkAdmissionLimiter();
  const releases = Array.from({ length: 16 }, (_, index) => admit(`synthetic_${index}`, 1000));
  assert.throws(() => admit("synthetic_overflow", 1000));
  releases[0](); releases[0](); const finish = admit("synthetic_replacement", 1000);
  assert.throws(() => admit("synthetic_overflow", 1000));
  finish(); for (const release of releases) release();
  assert.equal(typeof admit("synthetic_later", 1000), "function");
});

test("N1 passive identifier repeats in a batch aggregate once while retaining the latest source and earliest time", async () => {
  const c = networkTestContext(); const stored = [];
  const tx = (strings, ...values) => {
    if (!Array.isArray(strings) || !Object.hasOwn(strings, "raw")) { stored.push(strings); return { rows: strings }; }
    return Promise.resolve([]);
  };
  const first = record("asset"), last = record("asset");
  first.firstSeen = "2026-10-24T10:00:00Z"; last.lastSeen = "2026-10-24T13:00:00Z";
  const item = (value, id) => ({ observation: { identity: c.registration, sourceIdentity: { observationId: id }, record: value }, evidenceCapsules: [] });
  await c.load("src/repositories/network-sensor/derived-store.ts").persistNetworkDerived(tx, scope, [item(first, "obs_first"), item(last, "obs_last")]);
  const identifiers = stored.find((rows) => rows[0]?.identifier_kind);
  assert.equal(identifiers.length, 1); assert.equal(identifiers[0].observation_id, "obs_last");
  assert.equal(identifiers[0].first_seen, first.firstSeen); assert.equal(identifiers[0].last_seen, last.lastSeen);
  assert.equal(stored.find((rows) => rows[0]?.asset_id && !rows[0]?.identifier_kind).length, 2);
});

test("N1 scoped read query binds complete tie cursor and evidence availability without mutating source", async () => {
  const c = networkTestContext(); await c.handler()(c.request(c.batch([flow(), record("detection")])));
  const detection = [...c.state.observations.values()].find((item) => item.record.recordType === "detection");
  const calls = [];
  const tx = async (strings, ...values) => { calls.push({ sql: strings.join("?"), values }); return [{ record: detection, evidence_availability: "CAPSULE_ONLY" }]; };
  const { listNetworkObservations } = c.load("src/repositories/network-sensor/read-store.ts");
  const rows = await listNetworkObservations(tx, { cursor: { observedAt: at, observationId: "tied_record", sensorId: "sensor_fixture_01" }, limit: 10 });
  const row = c.load("src/lib/network-sensor/read-model.ts").independentNetworkRow(rows[0], new Date(at));
  assert.equal(row.evidenceAvailability, "CAPSULE_ONLY"); assert.equal(row.originalEvidenceAvailable, false);
  assert.equal(row.observation.completeness, "simulated"); assert.equal(row.endpointIdentityAuthority, "NONE");
  const original = structuredClone(rows[0]); original.record.completeness = "complete";
  const projected = c.load("src/lib/network-sensor/read-model.ts").independentNetworkRow(original, new Date(at));
  assert.equal(projected.sourceCompleteness, "complete"); assert.equal(projected.effectiveCompleteness, "partial");
  assert.equal(original.record.completeness, "complete");
  assert.ok(calls[0].values.includes("tied_record")); assert.ok(calls[0].values.includes("sensor_fixture_01"));
  assert.match(calls[0].sql, /o\.observed_at desc,o\.observation_id asc,o\.sensor_id asc/);
  for (const key of ["tenant_id", "organization_id", "environment_id", "sensor_id"]) assert.ok(calls[0].sql.includes(`s.${key}=o.${key}`));
  await assert.rejects(() => listNetworkObservations(tx, { cursor: { observedAt: at }, limit: 10 }));
  assert.equal(calls.length, 1);
});

test("N1 PostgreSQL adapter reuses the shared pool and exact RLS scope, serializing quota/expiry without cross-scope scheduler", async () => {
  const calls = [], bindings = []; let pools = 0;
  const tx = async (strings, ...values) => { calls.push({ sql: strings.join("?"), values }); return []; };
  const client = {};
  const load = sourceLoader({
    "@/repositories/postgres-insider-risk/client": { getPostgresClient() { pools++; return client; } },
    "@/repositories/postgres-insider-risk/rls": { async withRlsScope(pool, binding, work) { assert.equal(pool, client); bindings.push(binding); return work(tx); } },
  });
  const repo = load("src/repositories/network-sensor/postgres.repository.ts").postgresNetworkSensorRepository;
  await repo.transaction(scope, async (unit) => { assert.equal(typeof unit.getCredential, "function"); });
  await repo.expire(scope, at, 5); await repo.list(scope, { limit: 5 });
  assert.equal(pools, 3); assert.deepEqual(bindings, [scope, scope, scope]);
  assert.equal(calls.filter((call) => call.sql.includes("pg_advisory_xact_lock")).length, 2);
  assert.ok(calls.some((call) => call.sql.includes("not legal_hold")));
  assert.ok(calls.some((call) => call.sql.includes("replaces_credential_id=c.id")));
  await assert.rejects(() => repo.expire(scope, at, 1001)); assert.equal(pools, 3);
});

test("N1 backend storage bounds reject NULs and respect JSON Schema Unicode code-point lengths", () => {
  const c = networkTestContext(), { compileNetworkSchema } = c.load("src/schemas/network-schema-compiler.ts");
  const schema = compileNetworkSchema({ type: "string", minLength: 1, maxLength: 1 }, {});
  assert.equal(schema.safeParse("\u{1F600}").success, true); assert.equal(schema.safeParse("\0").success, false);
  const bad = flow(); bad.sourceRecordId = "record_\0_fixture";
  assert.equal(c.load("src/schemas/network-sensor.schema.ts").networkRecordSchema.safeParse(bad).success, false);
});
