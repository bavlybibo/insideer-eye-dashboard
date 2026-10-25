import test from "node:test";
import assert from "node:assert/strict";
import { networkWorkspaceLoader } from "../network-workspace-loader.mjs";

const load = networkWorkspaceLoader(), fixtures = load("tests/fixtures/network-workspace.ts");
const { workspaceRecordsPage } = load("src/lib/network-workspace/query.ts");
const scope = fixtures.workspaceFixtureScope;
const query = { source: "ALL", kind: "ALL", search: "", page: 1, pageSize: 5 };
const fixture = () => fixtures.createNetworkWorkspaceFixture();

test("N2 source filter retains all three classes separately and narrows category/search locally", () => {
  const { model } = fixture();
  for (const source of ["AGENT_DERIVED", "NETWORK_SENSOR", "CORRELATED"]) {
    const result = workspaceRecordsPage(model.records, { ...query, source, pageSize: 100 });
    assert.ok(result.total); assert.ok(result.rows.every((row) => row.sourceClass === source));
  }
  assert.equal(workspaceRecordsPage(model.records, { ...query, kind: "tls" }).total, 1);
  assert.equal(workspaceRecordsPage(model.records, { ...query, source: "AGENT_DERIVED", kind: "flow" }).total, 2);
  assert.equal(workspaceRecordsPage(model.records, { ...query, source: "NETWORK_SENSOR", kind: "flow" }).total, 1);
  assert.equal(workspaceRecordsPage(model.records, { ...query, search: "linux_procfs_fixture" }).total, 1);
});

test("N2 tied timestamps have deterministic source-identity ordering across pages with no loss/duplication", () => {
  const { model } = fixture(), all = [];
  const first = workspaceRecordsPage(model.records, query);
  for (let page = 1; page <= first.pages; page++) all.push(...workspaceRecordsPage([...model.records].reverse(), { ...query, page }).rows);
  assert.equal(all.length, model.records.length); assert.equal(new Set(all.map((row) => row.key)).size, all.length);
  assert.deepEqual(all.map((row) => row.key), workspaceRecordsPage(model.records, { ...query, pageSize: 100 }).rows.map((row) => row.key));
});

test("N2 local pagination clamps after filters and rejects invalid resource bounds", () => {
  const { model } = fixture();
  assert.equal(workspaceRecordsPage(model.records, { ...query, source: "CORRELATED", page: 99 }).page, 1);
  for (const invalid of [{ page: 0 }, { pageSize: 1001 }, { search: "a".repeat(201) }]) assert.throws(() => workspaceRecordsPage(model.records, { ...query, ...invalid }));
});

test("N2 scoped Agent pivots require unique exact authoritative device association", () => {
  const { endpointNetworkSourceIndex, endpointNetworkProvenance } = load("src/lib/network-workspace/endpoint-provenance.ts");
  const event = { ...scope, deviceId: "device_fixture", source: "endpoint_fixture", ingestedAt: fixtures.workspaceFixtureAt, truthState: "partial" };
  const agent = { ...scope, id: "agent_fixture", deviceId: event.deviceId };
  assert.equal(endpointNetworkProvenance(event, endpointNetworkSourceIndex([agent])).sourceAgentId, "agent_fixture");
  assert.equal(endpointNetworkProvenance(event, endpointNetworkSourceIndex([agent, { ...agent, id: "ambiguous" }])).sourceAgentId, undefined);
  assert.equal(endpointNetworkProvenance(event, endpointNetworkSourceIndex([{ ...agent, tenantId: "foreign" }])).sourceAgentId, undefined);
});

test("N2 page read settles providers independently, does two bounded source reads and preserves valid data", async () => {
  const { getNetworkWorkspaceRead } = load("src/services/network-workspace/read.service.ts");
  for (const failed of ["endpoint", "network"]) {
    const f = fixture(); let endpointCalls = 0, networkCalls = 0;
    const result = await getNetworkWorkspaceRead(scope, { endpoint: async () => { endpointCalls++; if (failed === "endpoint") throw new Error("internal_provider_error_do_not_render"); return { data: f.data, sensors: f.sensors, alerts: { alerts: [] } }; },
      network: async () => { networkCalls++; if (failed === "network") throw new Error("internal_network_error_do_not_render"); return { state: "AVAILABLE", rows: fixtures.networkWorkspaceFixtureRecords() }; },
      access: async () => ({ connections: true, sensors: true, evidence: true }), now: () => new Date(fixtures.workspaceFixtureAt) });
    assert.equal(endpointCalls, 1); assert.equal(networkCalls, 1); assert.ok(result.model.records.length);
    assert.equal(result.model.records.some((row) => row.sourceClass === (failed === "endpoint" ? "NETWORK_SENSOR" : "AGENT_DERIVED")), true);
    assert.doesNotMatch(JSON.stringify(result.model), /internal_.*do_not_render/);
  }
});

test("N2 disabled Network causes no independent authorization, DB or producer access", async () => {
  const f = fixture(); let authorization = 0;
  const result = await load("src/services/network-workspace/read.service.ts").getNetworkWorkspaceRead(scope, {
    endpoint: async () => ({ data: f.data, sensors: f.sensors, alerts: { alerts: [] } }), network: async () => ({ state: "DISABLED", rows: [] }),
    access: async () => { authorization++; throw new Error("must_not_run"); }, now: () => new Date(fixtures.workspaceFixtureAt),
  });
  assert.equal(authorization, 0); assert.deepEqual(result.endpoint.data, f.data); assert.equal(result.model.sensorState, "NETWORK_SENSOR_DISABLED");
});

test("N2 unauthorized independent reads remain restricted while permitted endpoint behavior survives", async () => {
  const f = fixture();
  const result = await load("src/services/network-workspace/read.service.ts").getNetworkWorkspaceRead(scope, { endpoint: async () => ({ data: f.data, sensors: f.sensors, alerts: { alerts: [] } }),
    network: async () => ({ state: "AVAILABLE", rows: fixtures.networkWorkspaceFixtureRecords() }), access: async () => ({ connections: false, sensors: false, evidence: false }), now: () => new Date(fixtures.workspaceFixtureAt) });
  assert.equal(result.model.sensorState, "NETWORK_SENSOR_RESTRICTED"); assert.equal(result.model.records.length, 2);
});

test("N2 over-bound/malformed provider collections fail independently without a whole-workspace failure", () => {
  const f = fixture(), compose = load("src/lib/network-workspace/compose.ts").composeNetworkWorkspace;
  const model = compose(scope, { state: "AVAILABLE", rows: f.data.paths }, { state: "AVAILABLE", rows: Array.from({ length: 1001 }, () => fixtures.networkWorkspaceFixtureRecords()[0]) }, { connections: true, sensors: true, evidence: true }, new Date(fixtures.workspaceFixtureAt));
  assert.equal(model.records.length, 2); assert.equal(model.sensorState, "NETWORK_SENSOR_UNAVAILABLE");
});
