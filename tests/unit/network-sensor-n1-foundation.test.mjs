import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { networkTestContext, flow, dns, tls, record, at, epoch, catalog } from "../network-sensor-fixtures.mjs";

test("N1 strict compiled approved schemas accept all seven records and reject unknown/missing/enum/scope/calendar defects", () => {
  const { load } = networkTestContext(); const { networkRecordSchema } = load("src/schemas/network-sensor.schema.ts");
  for (const good of [flow(), dns(), tls(), record("asset"), record("detection"), record("sensor_health"), record("correlation")]) {
    assert.equal(networkRecordSchema.safeParse(good).success, true, good.recordType);
    for (const mutate of [(x) => { x.payload = "forbidden"; }, (x) => { delete x.sensorId; }, (x) => { x.truthState = "http_success"; }, (x) => { x.scope.tenantId = ""; }, (x) => { x.observedAt = "2026-02-30T12:00:00Z"; }, (x) => { x.quality.extra = true; }]) {
      const bad = structuredClone(good); mutate(bad); assert.equal(networkRecordSchema.safeParse(bad).success, false, good.recordType);
    }
  }
  const optional = flow(); delete optional.durationMilliseconds;
  assert.equal(networkRecordSchema.safeParse(optional).success, true);
  for (const good of [dns(), tls()]) { good[good.recordType === "dns" ? "authoritative" : "established"] = "false"; assert.equal(networkRecordSchema.safeParse(good).success, false); }
});

test("N1 ordinary/production runtime remains disabled and direct disabled API has no dependency access", async () => {
  const c = networkTestContext(); const { networkSensorConfiguration } = c.load("src/lib/network-sensor/config.ts");
  assert.equal(networkSensorConfiguration({}).enabled, false);
  assert.equal(networkSensorConfiguration({ INSIDEER_ENVIRONMENT: "production", INSIDEER_NETWORK_SENSOR_QUALIFICATION_ENABLED: "true" }).enabled, false);
  const response = await c.handler("observations", { enabled: false, maximumBodyBytes: 10, productionRegistered: false })(c.request({}));
  assert.equal(response.status, 503); assert.equal(c.state.writes, 0); assert.equal(c.state.audit.length, 0);
});

test("N1 IAM delta is exactly two machine writes with no automatic operator grants", () => {
  const writes = catalog.permissions.filter((row) => ["network.observations.ingest", "network.sensor.heartbeat"].includes(row.id));
  assert.equal(writes.length, 2);
  for (const permission of writes) { assert.equal(permission.service_account_compatible, true); assert.equal(permission.audit_required, true); assert.equal(permission.policy_required, true); assert.deepEqual(permission.allowed_scope_types, ["environment"]); }
  const roles = readFileSync("src/config/rbac.ts", "utf8");
  assert.doesNotMatch(roles, /network\.observations\.ingest|network\.sensor\.heartbeat/);
});

test("N1 zero-Agent flow/DNS/TLS ingest is scoped and waits for persistence acceptance", async () => {
  const c = networkTestContext(); const response = await c.handler()(c.request(c.batch([flow(), dns(), tls()])));
  assert.equal(response.status, 200); assert.equal(c.state.observations.size, 3);
  const receipt = await response.json(); assert.equal(receipt.dispositions.every((item) => item.disposition === "accepted"), true);
  for (const item of c.state.observations.values()) { assert.equal(item.sourceClass, "NETWORK_SENSOR"); assert.equal(item.record.truthState, "simulated"); assert.equal("agentId" in item.identity, false); assert.equal("deviceId" in item.identity, false); }
  for (const mode of ["simulated", "replay"]) {
    const bad = flow(); bad.truthState = "provider_observed"; bad.quality.collectionMode = mode;
    assert.equal((await c.handler()(c.request(c.batch([bad], `batch_bad_${mode}`)))).status, 422);
    assert.equal(c.state.writes, 3);
  }
});

test("N1 authentication rejects human/Agent/generic-service/malformed credentials before writes", async () => {
  for (const token of ["human_session_fixture", "ie_agent_synthetic", "ie_sa_synthetic", "ie_ns_v1.invalid.invalid"]) {
    const c = networkTestContext(); const response = await c.handler()(c.request(c.batch(), token)); assert.equal(response.status, 401); assert.equal(c.state.writes, 0);
  }
  const c = networkTestContext(); const response = await c.handler()(c.request(c.batch(), c.issued.token, { cookie: "synthetic_browser_cookie" })); assert.equal(response.status, 401);
});

test("N1 SERVICE membership/grant revocation, credential expiry/revocation and wrong secret fail closed", async () => {
  for (const mutation of [(c) => c.setGrants([]), (c) => c.setPrincipalState("DISABLED"), (c) => { c.state.credentials.get(c.issued.credential.keyId).revokedAt = at; }, (c) => { c.state.credentials.get(c.issued.credential.keyId).expiresAt = at; }]) {
    const c = networkTestContext(); mutation(c); const response = await c.handler()(c.request(c.batch())); assert.ok([401, 403].includes(response.status)); assert.equal(c.state.writes, 0);
  }
  const c = networkTestContext(); const token = c.issued.token.slice(0, -1) + (c.issued.token.endsWith("a") ? "b" : "a");
  assert.equal((await c.handler()(c.request(c.batch(), token))).status, 401);
});

test("N1 cross-tenant/environment/sensor records and envelopes cannot spoof the authenticated resource", async () => {
  for (const mutate of [(b) => { b.envelope.scope.tenantId = "foreign"; }, (b) => { b.envelope.scope.environmentId = "foreign"; }, (b) => { b.envelope.sensorId = "sensor_foreign_001"; }, (b) => { b.envelope.observations[0].scope.tenantId = "foreign"; }]) {
    const c = networkTestContext(); const body = c.batch(); mutate(body); assert.equal((await c.handler()(c.request(body))).status, 403); assert.equal(c.state.writes, 0);
  }
});

test("N1 missing/disabled/unbounded retention rejects before observation persistence", async () => {
  for (const mutation of [(p) => { delete p.flow_summary; }, (p) => { p.flow_summary.enabled = false; }, (p) => { p.flow_summary.maximumRows = 0; }, (p) => { p.flow_summary.retainForSeconds = Infinity; }]) {
    const c = networkTestContext(); mutation(c.state.sensors.get(c.registration.sensorId).retention);
    const response = await c.handler()(c.request(c.batch())); assert.equal(response.status, 503); assert.equal(c.state.writes, 0);
  }
});

test("N1 retry/batch duplicates are immutable; same batch ID with different bytes conflicts", async () => {
  const c = networkTestContext(); const body = c.batch();
  assert.equal((await c.handler()(c.request(body))).status, 200);
  const retry = await c.handler()(c.request(body)); assert.equal(retry.status, 200); assert.equal(c.state.writes, 1);
  const changed = c.batch([dns()]); assert.equal((await c.handler()(c.request(changed))).status, 409); assert.equal(c.state.writes, 1);
  const repeated = c.batch([flow(), flow()], "batch_duplicates_001"); repeated.sourceRecords[1].ordinal = 0;
  const result = await c.handler()(c.request(repeated)); assert.equal(result.status, 200); assert.equal(c.state.writes, 1);
  assert.equal((await result.json()).dispositions.every((item) => item.disposition === "duplicate"), true);
});

test("N1 source-generation identity distinguishes restart/rotation/ordinal without IP-time dedupe", async () => {
  const c = networkTestContext();
  for (const [index, sourceEpoch] of [epoch, "generation:aaaaaaaa-1234-1234-1234-123456789abc"].entries()) assert.equal((await c.handler()(c.request(c.batch([flow()], `batch_epoch_${index}`, sourceEpoch)))).status, 200);
  const ordinal = c.batch([flow()], "batch_ordinal_001"); ordinal.sourceRecords[0].ordinal = 12;
  assert.equal((await c.handler()(c.request(ordinal))).status, 200); assert.equal(c.state.observations.size, 3);
});

test("N1 storage failure returns no receipt and transaction-port rollback preserves retry identity", async () => {
  const c = networkTestContext(); c.failPersistence();
  const response = await c.handler()(c.request(c.batch())); assert.equal(response.status, 503); assert.equal(c.state.writes, 0); assert.equal(c.state.batches.size, 0);
  assert.equal("dispositions" in await response.json(), false);
});

test("N1 health permission is separate from ingest; successful receipt alone is not healthy source", async () => {
  const c = networkTestContext(); const health = record("sensor_health");
  assert.equal((await c.handler("heartbeat")(c.request(c.batch([health])))).status, 200);
  assert.equal((await c.handler()(c.request(c.batch([health], "batch_health_wrong_route")))).status, 403);
  const { networkSensorHealth } = c.load("src/lib/network-sensor/provider.ts");
  assert.equal(networkSensorHealth(health, at, new Date(at)).healthy, false);
  health.quality.coverage = "full";
  assert.equal(networkSensorHealth(health, at, new Date(at)).healthy, false);
  health.truthState = "provider_observed"; health.quality.coverage = "full";
  assert.equal(networkSensorHealth(health, at, new Date(at)).healthy, true);
  health.lastSourceRecordAt = "2026-10-24T10:00:00Z";
  assert.equal(networkSensorHealth(health, at, new Date(at)).sourceState, "stale");
});
