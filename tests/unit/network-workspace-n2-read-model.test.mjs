import test from "node:test";
import assert from "node:assert/strict";
import { networkWorkspaceLoader } from "../network-workspace-loader.mjs";

const load = networkWorkspaceLoader();
const fixture = load("tests/fixtures/network-workspace.ts");
const { composeNetworkWorkspace } = load("src/lib/network-workspace/compose.ts");
const access = { connections: true, sensors: true, evidence: true };
const now = new Date(fixture.workspaceFixtureAt), scope = fixture.workspaceFixtureScope;

test("N2 mixed read model has explicit Windows/Linux Agent, Sensor and Correlated sources with no address-time collapse", () => {
  const { model } = fixture.createNetworkWorkspaceFixture();
  assert.deepEqual([...new Set(model.records.map((row) => row.sourceClass))].sort(), ["AGENT_DERIVED", "CORRELATED", "NETWORK_SENSOR"]);
  assert.equal(model.records.filter((row) => row.sourceClass === "AGENT_DERIVED").length, 2);
  assert.equal(model.records.filter((row) => row.kind === "flow").length, 1);
  assert.equal(model.records.length, 14); assert.equal(model.visibility, "MIXED_PROVIDERS");
});

test("N2 explicit endpoint provenance is owned by the producer; missing source class is rejected rather than inferred", () => {
  const { data } = fixture.createNetworkWorkspaceFixture("disabled");
  for (const row of data.paths) { assert.equal(row.sourceClass, "AGENT_DERIVED"); assert.match(row.sourceAgentId, /^agent_/); }
  const forged = { ...data.paths[0] }; delete forged.sourceClass;
  const model = composeNetworkWorkspace(scope, { state: "AVAILABLE", rows: [forged] }, { state: "DISABLED", rows: [] }, access, now);
  assert.equal(model.records.length, 0); assert.equal(model.providers[0].rejected, 1);
});

test("N2 disabled/no-sensor fallback keeps endpoint paths and original metrics intact", () => {
  const mixed = fixture.createNetworkWorkspaceFixture(), disabled = fixture.createNetworkWorkspaceFixture("disabled");
  assert.deepEqual(disabled.data, mixed.data);
  assert.equal(disabled.model.visibility, "AGENT_DERIVED_ONLY"); assert.equal(disabled.model.sensorState, "NETWORK_SENSOR_DISABLED");
  assert.equal(disabled.model.records.length, 2);
});

test("N2 public projection excludes credential/SERVICE/retention/audit bindings and raw stored DTOs", () => {
  const rows = fixture.networkWorkspaceFixtureRecords();
  rows[0].secretHash = "private_hash_fixture_do_not_render"; rows[0].audit = { internal: "private_audit_fixture_do_not_render" };
  const model = composeNetworkWorkspace(scope, { state: "AVAILABLE", rows: [] }, { state: "AVAILABLE", rows }, access, now);
  const serialized = JSON.stringify(model);
  assert.doesNotMatch(serialized, /private_.*do_not_render|principalId|credentialId|secretHash|retainedBytes|recordClasses|sourceEpochId/);
  assert.equal("record" in model.records[0], false);
});

test("N2 foreign tenant/org/environment and scope-mismatched records are rejected without losing other valid records", () => {
  for (const dimension of ["tenantId", "organizationId", "environmentId"]) {
    const rows = fixture.networkWorkspaceFixtureRecords(); rows[0].identity[dimension] = "foreign_fixture";
    const model = composeNetworkWorkspace(scope, { state: "AVAILABLE", rows: [] }, { state: "AVAILABLE", rows }, access, now);
    assert.equal(model.records.length, 11); assert.equal(model.providers[1].rejected, 1);
    assert.doesNotMatch(JSON.stringify(model), /foreign_fixture/);
  }
});

test("N2 malformed Network record degrades its provider without erasing valid Agent/Sensor/correlation data", () => {
  const { model } = fixture.createNetworkWorkspaceFixture("malformed");
  assert.equal(model.records.length, 13); assert.equal(model.providers[1].state, "DEGRADED");
  assert.equal(model.records.filter((row) => row.sourceClass === "AGENT_DERIVED").length, 2);
  assert.doesNotMatch(JSON.stringify(model), /must_not_render/);
});

test("N2 a passive uncorrelated asset stays observed and has no managed-device or Agent pivot", () => {
  const asset = fixture.createNetworkWorkspaceFixture().model.records.find((row) => row.kind === "asset");
  assert.match(asset.title, /Observed asset/); assert.equal(asset.pivot, undefined); assert.equal(asset.agentId, undefined);
  assert.ok(asset.facts.some((fact) => fact.value.includes("not a managed endpoint")));
});

test("N2 correlation remains a confidence/window/evidence relationship with no authoritative endpoint pivot", () => {
  const row = fixture.createNetworkWorkspaceFixture().model.records.find((record) => record.kind === "correlation");
  assert.equal(row.sourceClass, "CORRELATED"); assert.equal(row.pivot, undefined);
  for (const label of ["Relationship type", "Confidence", "Window start", "Window end", "Source providers"]) assert.ok(row.facts.some((fact) => fact.label === label));
  assert.ok(row.evidenceIds.length); assert.match(row.title, /Potential/);
});

test("N2 healthy connectivity never upgrades simulated capture; stale/degraded source limits stay visible", () => {
  const { model } = fixture.createNetworkWorkspaceFixture();
  for (const row of model.records.filter((row) => row.health)) { assert.equal(row.health.healthy, false); assert.equal(row.truthState, "simulated"); }
  assert.equal(fixture.createNetworkWorkspaceFixture("stale").model.sensorState, "NETWORK_SENSOR_STALE");
  assert.equal(fixture.createNetworkWorkspaceFixture("degraded").model.sensorState, "NETWORK_SENSOR_DEGRADED");
  assert.equal(model.records.find((row) => row.sensorId === "sensor_degraded_fixture").health.lossRecorded, true);
});

test("N2 current four detections remain read-only and use the unchanged explicit adapter", () => {
  const { model } = fixture.createNetworkWorkspaceFixture(); const detections = model.records.filter((row) => row.kind === "detection");
  assert.equal(detections.length, 4); assert.equal(model.alertPromotion, "DISABLED");
  for (const row of detections) { assert.equal(row.completeness, "simulated"); assert.equal(row.evidenceState, "PARTIAL"); assert.ok(row.facts.some((fact) => fact.label === "Evidence reference")); }
});

test("N2 adapter rejection stays unavailable/partial and does not erase the original Network detection", () => {
  const { model } = fixture.createNetworkWorkspaceFixture("adapter-rejected");
  const row = model.records.find((record) => record.kind === "detection");
  assert.equal(row.evidenceState, "UNAVAILABLE"); assert.notEqual(row.completeness, "complete");
  assert.ok(row.facts.some((fact) => fact.label === "Evidence adapter"));
});

test("N2 per-kind read permissions omit disallowed records and never widen operator rights", () => {
  const rows = fixture.networkWorkspaceFixtureRecords();
  const model = composeNetworkWorkspace(scope, { state: "AVAILABLE", rows: [] }, { state: "AVAILABLE", rows }, { connections: true, sensors: false, evidence: false }, now);
  assert.equal(model.records.length, 1); assert.equal(model.records[0].kind, "flow");
});

test("N2 related-observation pivots are bound to scoped sensor generation and never ambiguous original IDs", () => {
  const rows = fixture.networkWorkspaceFixtureRecords();
  const original = rows[0], otherGeneration = structuredClone(original);
  const identity = load("src/lib/network-sensor/identity.ts");
  otherGeneration.sourceIdentity = identity.networkSourceIdentity(otherGeneration.identity, otherGeneration.record, {
    ...otherGeneration.sourceIdentity, sourceEpochId: "generation:aaaaaaaa-1234-1234-1234-123456789abc" });
  const model = composeNetworkWorkspace(scope, { state: "AVAILABLE", rows: [] }, { state: "AVAILABLE", rows: [...rows, otherGeneration] }, access, now);
  const foreign = model.records.find((row) => row.observationId === otherGeneration.sourceIdentity.observationId);
  assert.equal(foreign.relatedObservationKeys.length, 0);
  const originalRow = model.records.find((row) => row.observationId === original.sourceIdentity.observationId);
  assert.equal(originalRow.relatedObservationKeys.length, 5);
});

test("N2 disabled/unconfigured/empty/loading/provider failures remain distinct", () => {
  const expected = { disabled: "NETWORK_SENSOR_DISABLED", "not-configured": "NO_NETWORK_SENSOR_CONFIGURED", "no-data": "NETWORK_SENSOR_NO_DATA", loading: "NETWORK_SENSOR_LOADING", "network-failure": "NETWORK_SENSOR_UNAVAILABLE" };
  for (const [scene, state] of Object.entries(expected)) assert.equal(fixture.createNetworkWorkspaceFixture(scene).model.sensorState, state);
  assert.equal(fixture.createNetworkWorkspaceFixture("empty").model.visibility, "NO_NETWORK_VISIBILITY");
  assert.equal(fixture.createNetworkWorkspaceFixture("agent-failure").model.records.some((row) => row.sourceClass === "NETWORK_SENSOR"), true);
  const partial = fixture.createNetworkWorkspaceFixture("correlation-failure").model;
  assert.equal(partial.records.some((row) => row.sourceClass === "CORRELATED"), false);
  assert.equal(partial.records.some((row) => row.kind === "flow"), true);
  assert.equal(partial.providers[2].state, "UNAVAILABLE");
});
