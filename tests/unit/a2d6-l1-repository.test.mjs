import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "../load-source-module.mjs";

const scope = { tenantId: "tenant_l1_test", organizationId: "org_l1_test", environmentId: "env_l1_test" };
const at = "2026-10-24T12:00:00.000Z";
function event(index, deviceId = "linux_fixture") {
  return { ...scope, eventId: `evt_l1_${String(index).padStart(3, "0")}`, deviceId, occurredAt: at, eventType: "process_start",
    truthState: deviceId === "linux_fixture" ? "partial" : "provider_observed", process: { pid: index + 10, name: "fixture" },
    metadata: deviceId === "linux_fixture" ? { providerIdentity: "LINUX_AGENT", processInstanceIdentity: { schemaVersion: "2.0", platform: "linux", provider: "linux_procfs", pid: index + 10,
      bootIdentity: "12345678-1234-1234-1234-123456789abc", startIdentity: { kind: "proc_start_ticks", value: String(index + 100) } } } : {} };
}
function memoryRepository() {
  let state = { telemetryEvents: [], telemetryProcessing: [] };
  const load = sourceLoader({ "@/repositories/json-file-store": { JsonFileStore: class {
    async read() { return structuredClone(state); }
    async update(fn) { state = fn(structuredClone(state)); return structuredClone(state); }
  } } });
  const { DevelopmentInsiderRiskRepository } = load("src/repositories/development-insider-risk.repository.ts");
  return new DevelopmentInsiderRiskRepository();
}

test("existing JSON repository preserves exact Linux identity, filtering, first/subsequent pages and duplicate handling", async () => {
  const repository = memoryRepository();
  const events = Array.from({ length: 25 }, (_, index) => event(index));
  for (const value of [...events, ...Array.from({ length: 4 }, (_, index) => event(index + 100, "windows_fixture")),
    { ...event(999), organizationId: "other_org" }, { ...event(998), eventType: "network_connection" }]) await repository.insertTelemetryEvent(value);
  assert.equal((await repository.insertTelemetryEvent(events[3])).created, false);
  const query = { page: 1, pageSize: 10, eventTypes: ["process_start", "process_stop"] };
  const first = await repository.listTelemetryEventsForDevice(scope, "linux_fixture", query);
  const second = await repository.listTelemetryEventsForDevice(scope, "linux_fixture", { ...query, page: 2 });
  const third = await repository.listTelemetryEventsForDevice(scope, "linux_fixture", { ...query, page: 3 });
  assert.equal(first.total, 25);
  assert.equal(second.total, 25);
  assert.equal(third.events.length, 5);
  assert.equal(new Set([...first.events, ...second.events, ...third.events].map((row) => row.eventId)).size, 25);
  assert.equal(first.events[0].eventId, "evt_l1_024");
  assert.deepEqual(first.events[0].metadata.processInstanceIdentity, events[24].metadata.processInstanceIdentity);
  const windows = await repository.listTelemetryEventsForDevice(scope, "windows_fixture", query);
  assert.equal(windows.total, 4);
  assert.equal((await repository.listTelemetryEventsForDevice(scope, "linux_fixture", { ...query, eventTypes: ["network_connection"] })).total, 1);
});

test("Linux current-process repository projection rejects PID-only data and distinguishes reused PIDs", async () => {
  const repository = memoryRepository();
  const first = event(1);
  const second = { ...event(2), process: first.process };
  second.metadata.processInstanceIdentity.pid = first.process.pid;
  await repository.insertTelemetryEvent(first);
  await repository.insertTelemetryEvent(second);
  await repository.insertTelemetryEvent({ ...first, eventId: "evt_l1_stop", eventType: "process_stop", occurredAt: "2026-10-24T12:00:01.000Z" });
  await repository.insertTelemetryEvent({ ...event(3), metadata: {} });
  const result = await repository.listCurrentProcessesForDevice(scope, "linux_fixture", { page: 1, pageSize: 10, platform: "linux" });
  assert.equal(result.total, 1);
  assert.equal(result.events[0].eventId, second.eventId);
  assert.equal(result.events[0].metadata.processInstanceIdentity.startIdentity.value, "102");
  await repository.insertTelemetryEvent(event(100, "windows_fixture"));
  const windows = await repository.listCurrentProcessesForDevice(scope, "windows_fixture", { page: 1, pageSize: 10 });
  assert.equal(windows.total, 1);
});

test("shared PostgreSQL read query binds scope/device/page and has an explicit Linux no-PID-fallback key", async () => {
  const load = sourceLoader();
  const { listCurrentProcessesForDevice } = load("src/repositories/postgres-insider-risk/telemetry-store.ts");
  const calls = [];
  const sql = async (strings, ...values) => { calls.push({ text: strings.join("?"), values }); return []; };
  for (const platform of ["linux", "windows"]) {
    await listCurrentProcessesForDevice(sql, scope, "device_l1_fixture", { page: 2, pageSize: 10, platform });
    const call = calls.at(-1);
    for (const value of [scope.tenantId, scope.organizationId, scope.environmentId, "device_l1_fixture", 10]) assert.ok(call.values.includes(value));
    assert.match(call.text, /order by process_key, occurred_at desc, id desc/);
    assert.match(call.text, /order by occurred_at desc, id desc/);
    assert.match(call.text, /case when \? then[\s\S]*bootIdentity[\s\S]*proc_start_ticks[\s\S]*else coalesce/);
    assert.equal(call.values[0], platform === "linux");
  }
  assert.equal(calls.length, 2, "one query per request, not per process");
});

test("actual observation route keeps canonical Linux/Windows history, paging/filtering, and session-empty state explicit", async () => {
  const repository = memoryRepository();
  for (let index = 0; index < 15; index++) {
    await repository.insertTelemetryEvent(event(index));
    await repository.insertTelemetryEvent(event(index + 100, "windows_fixture"));
  }
  let os = "linux", age = 7200;
  const facade = {};
  const load = sourceLoader({
    "@/lib/api/auth": { authorizeApi: async () => ({ ok: true, scope, user: { id: "operator_fixture", role: "super_admin" } }) },
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => ({
      async getAgent() { return { ...scope, id: "agent_l1_fixture", os, deviceId: os === "linux" ? "linux_fixture" : "windows_fixture" }; },
      async listHeartbeats() {
        const stamp = new Date(Date.now() - age * 1000).toISOString();
        return [{ receivedAt: stamp, observedAt: stamp, sessionPresence: [], sensors: [{ id: "session_presence", state: "active", lastObservedAt: stamp,
          quality: { provider: os === "linux" ? "linux_logind" : "windows_scm_wts", coverage: "full" } }] }];
      },
    }) },
    "@/repositories/insider-risk.repository.factory": { getInsiderRiskRepository: () => repository },
    "@/services/agent-control-plane.service": facade,
  });
  Object.assign(facade, load("src/services/agent-control-plane/errors.ts"));
  const route = load("src/app/api/agents/[agentId]/observations/route.ts");
  async function get(query) {
    const response = await route.GET(new Request(`http://test.invalid/api/agents/agent_l1_fixture/observations?${query}`), { params: Promise.resolve({ agentId: "agent_l1_fixture" }) });
    assert.equal(response.status, 200);
    return (await response.json()).data;
  }
  for (const platform of ["linux", "windows"]) {
    os = platform;
    const first = await get("kind=process_history&page=1&pageSize=10");
    const second = await get("kind=process_history&page=2&pageSize=10");
    assert.equal(first.total, 15); assert.equal(second.events.length, 5);
    assert.equal(new Set([...first.events, ...second.events].map((item) => item.eventId)).size, 15);
    assert.equal(first.providerIdentity, platform === "linux" ? "LINUX_AGENT" : "WINDOWS_AGENT");
    assert.equal((await get("kind=network&pageSize=10")).total, 0);
    assert.equal((await get("kind=session&pageSize=10")).currentSnapshotTruth.availability, "STALE");
    age = 0;
    assert.equal((await get("kind=session&pageSize=10")).currentSnapshotTruth.availability, "VALID_EMPTY");
    age = 7200;
  }
  os = "linux";
  const unsupported = await get("kind=registry&pageSize=10");
  assert.equal(unsupported.availability, "NOT_SUPPORTED_BY_PROVIDER");
  assert.equal(unsupported.observationTruth.truthClass, "UNAVAILABLE");
});
