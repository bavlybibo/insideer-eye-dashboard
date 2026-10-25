import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { sourceLoader } from "../../tests/load-source-module.mjs";

assert.equal(process.versions.node, "22.16.0");
const input = process.argv[2];
assert.ok(input, "Pass the external Rust producer fixture JSON path");
const bytes = readFileSync(input);
const packet = JSON.parse(bytes);
assert.equal(packet.synthetic, true);
assert.equal(packet.evidenceClass, "DETERMINISTIC_BEHAVIORAL");
const load = sourceLoader();
const { agentEventSchema, agentHeartbeatSchema } = load("src/schemas/agent-control-plane.schema.ts");
const { buildEndpointActivity } = load("src/services/endpoint-intelligence/activity.ts");
const { linuxObservationLabel, linuxReadOnlyCapabilities } = load("src/lib/agents/provider-profile.ts");
const manifest = JSON.parse(readFileSync("contracts/agent/authority/manifest.json", "utf8"));
assert.equal(manifest.authorityVersion, "1.5");
const cases = [];
for (const [index, event] of packet.events.entries()) {
  const parsed = agentEventSchema.safeParse(event);
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
  assert.deepEqual(parsed.data.metadata, event.metadata);
  assert.equal(parsed.data.truthState, "partial");
  assert.ok(linuxObservationLabel(parsed.data));
  cases.push({ name: `rust-producer-event-${index}`, passed: true, raw: event.metadata.rawEventType, canonical: event.eventType });
}
const start = packet.events.find((event) => event.eventType === "process_start");
const observedProcess = buildEndpointActivity([agentEventSchema.parse(start)]).currentProcesses[0];
assert.equal(observedProcess.instanceIdentity.bootIdentity, "12345678-1234-1234-1234-123456789abc");
assert.equal(observedProcess.instanceIdentity.pid, 8120);
assert.equal(observedProcess.instanceIdentity.startIdentity.value, "18446744073709551615");
cases.push({ name: "producer-serialization-validator-read-model-exact-identity", passed: true });
const file = packet.events.find((event) => event.eventType === "file_created");
assert.equal(file.file.classification, undefined);
assert.equal(file.metadata.classificationScope, "watched_path_metadata");
for (const invalid of [{ ...file, eventType: "unknown_linux_operation" },
  { ...file, file: { ...file.file, classification: "watched_path_metadata" } }]) {
  assert.equal(agentEventSchema.safeParse(invalid).success, false);
  cases.push({ name: "invalid-event-or-file-classification-rejected", passed: true });
}
const observedAt = "2026-10-24T12:00:00.000Z";
const base = { schemaVersion: "1.3", heartbeatId: "hb_l1_contract_fixture", observedAt,
  agent: { version: "0.1.1", capabilities: linuxReadOnlyCapabilities, uptimeSeconds: 10, restartCount: 0 },
  resources: { cpuPercent: 0, memoryBytes: 1024 }, policy: { id: "policy_fixture", version: "1", state: "acknowledged" },
  telemetry: { queueDepth: 0 }, integrity: { state: "verified" }, clock: { skewSeconds: 0 },
  sensors: linuxReadOnlyCapabilities.map((id) => ({ id, state: "active" })),
};
const common = { schemaVersion: "1.0", sessionId: 12, sessionType: "other", connectionState: "active", lockState: "unknown", lastTransitionAt: observedAt, observedAt };
for (const [name, sessions, expected] of [
  ["linux-empty", [], true],
  ["linux-nonempty", [{ ...common, provider: "linux_logind", providerState: "observed" }], true],
  ["windows-nonempty", [{ ...common, provider: "windows_scm_wts", providerState: "reconciled", sessionType: "rdp" }], true],
  ["linux-raw-tty", [{ ...common, provider: "linux_logind", providerState: "observed", sessionType: "tty" }], false],
  ["linux-windows-state", [{ ...common, provider: "linux_logind", providerState: "reconciled" }], false],
  ["windows-linux-state", [{ ...common, provider: "windows_scm_wts", providerState: "observed" }], false],
]) {
  assert.equal(agentHeartbeatSchema.safeParse({ ...base, sessionPresence: sessions }).success, expected, name);
  cases.push({ name: `full-heartbeat-${name}`, passed: true });
}
console.log(JSON.stringify({ evidenceClass: "DETERMINISTIC_BEHAVIORAL", synthetic: true, authority: "1.5", heartbeat: "1.3", sessionSchema: "1.0",
  node: process.version, producerFixtureSha256: createHash("sha256").update(bytes).digest("hex"), cases, passed: cases.length, failed: 0 }, null, 2));
