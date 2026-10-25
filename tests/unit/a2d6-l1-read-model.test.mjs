import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { sourceLoader } from "../load-source-module.mjs";

const load = sourceLoader();
const profile = load("src/lib/agents/provider-profile.ts");
const { sessionPresenceView } = load("src/lib/agents/session-presence-view.ts");
const { processObservationIdentitySchema, linuxProcessObservationIdentity } = load("src/lib/agents/process-observation-identity.ts");
const now = Date.parse("2026-10-24T12:00:00.000Z");
const at = new Date(now).toISOString();

test("Linux projection has six read-only providers and refuses hostile command flags; Windows passes through", () => {
  const capabilities = [...profile.linuxReadOnlyCapabilities, "safe_commands", "typed_containment_commands", "registry_activity"];
  assert.equal(profile.linuxReadOnlyCapabilities.length, 6);
  assert.deepEqual(profile.providerCapabilities("linux", capabilities), [...profile.linuxReadOnlyCapabilities]);
  assert.deepEqual(profile.providerCapabilities("windows", capabilities), capabilities);
  assert.equal(profile.agentProviderIdentity("linux"), "LINUX_AGENT");
  assert.equal(profile.agentProviderIdentity("windows"), "WINDOWS_AGENT");
  const sensors = profile.providerSensorSnapshots({ os: "linux", capabilities: ["health"], sensorStates: [] });
  assert.equal(sensors.length, 6);
  assert.equal(sensors[0].state, "starting");
  assert.equal(sensors[1].state, "not_supported");
  assert.equal(sensors[1].lastError, "NOT_SUPPORTED_BY_PROVIDER");
  assert.equal(sensors.some((sensor) => sensor.state === "error"), false);
});

test("sensor visualization keeps eleven canonical Windows rows and six Linux rows, with explicit mixed-fleet inventory", () => {
  const { canonicalAgentSensors, canonicalAgentSensorIds, AgentSensorConstellation } = load("src/features/agents/components/agent-sensor-visualization.tsx");
  const all = [...canonicalAgentSensorIds, "software_inventory"].map((id) => ({ id, state: "active", supported: true }));
  assert.equal(canonicalAgentSensors(all).length, 11);
  assert.equal(canonicalAgentSensors(all, "windows").length, 11);
  assert.deepEqual(canonicalAgentSensors(all, "linux").map((row) => row.id), [...profile.linuxReadOnlyCapabilities]);
  assert.equal(canonicalAgentSensors(all, "mixed").length, 12);
  const sensors = [{ id: "health", state: "active", supported: true }];
  for (const platform of [undefined, "windows", "linux", "mixed"]) {
    const markup = renderToStaticMarkup(createElement(AgentSensorConstellation, { sensors, platform }));
    assert.match(markup, platform === "linux" || platform === "mixed" ? /<strong>1\/1<\/strong>/ : /<strong>1\/11<\/strong>/);
  }
});

test("provider copy keeps Windows SCM/WTS detail while Linux names its observed limits", () => {
  const copy = load("src/features/agents/components/agent-provider-copy.ts");
  const shared = load("src/features/agents/components/agent-detail-shared.tsx");
  assert.equal(copy.providerCapabilityCopy("windows", "session_presence"), undefined);
  assert.match(shared.capabilityCopy.session_presence.description, /SCM.*WTS/);
  assert.match(copy.providerCapabilityCopy("linux", "session_presence").description, /No RDP inference/);
  assert.match(copy.providerCapabilityCopy("linux", "data_movement").description, /causality.*unavailable/);
  assert.equal(copy.capabilityPrivacyBoundary("clipboard_activity"), "Clipboard content is not collected.");
});

function heartbeat(os, state = "active", coverage = "full", age = 0) {
  const provider = os === "linux" ? "linux_logind" : "windows_scm_wts";
  const stamp = new Date(now - age * 1000).toISOString();
  return { receivedAt: stamp, observedAt: stamp, sessionPresence: [], sensors: [{
    id: "session_presence", state, lastObservedAt: stamp,
    quality: { provider, coverage, collectionMode: "reconciliation", droppedEvents: 0 },
  }] };
}

test("empty presence is only valid-empty with fresh complete provider proof, for both platforms", () => {
  for (const os of ["linux", "windows"]) {
    assert.equal(sessionPresenceView({ os }, heartbeat(os), now).state, "VALID_EMPTY");
    assert.equal(sessionPresenceView({ os }, heartbeat(os, "active", "full", 46), now).state, "STALE");
    assert.equal(sessionPresenceView({ os }, heartbeat(os, "degraded", "partial"), now).state, "DEGRADED");
    assert.equal(sessionPresenceView({ os }, heartbeat(os, "error", "unavailable"), now).state, "UNAVAILABLE");
    assert.equal(sessionPresenceView({ os }, heartbeat(os, "starting", "unknown"), now).state, "UNKNOWN");
    assert.equal(sessionPresenceView({ os }, undefined, now).state, "UNKNOWN");
    const noProof = heartbeat(os); delete noProof.sensors[0].quality;
    assert.equal(sessionPresenceView({ os }, noProof, now).state, "UNKNOWN");
    const dropped = heartbeat(os); dropped.sensors[0].quality.droppedEvents = 1;
    assert.equal(sessionPresenceView({ os }, dropped, now).state, "DEGRADED");
  }
});

test("nonempty observed Linux sessions retain unknown lock truth and do not acquire Windows semantics", () => {
  const h = heartbeat("linux");
  h.sessionPresence = [{ sessionId: 12, provider: "linux_logind", providerState: "observed", sessionType: "other", lockState: "unknown" }];
  const view = sessionPresenceView({ os: "linux" }, h, now);
  assert.equal(view.state, "OBSERVED");
  assert.deepEqual(view.sessions, h.sessionPresence);
  h.sensors[0].quality.provider = "windows_scm_wts";
  assert.equal(sessionPresenceView({ os: "linux" }, h, now).state, "UNKNOWN");
});

const target = { schemaVersion: "2.0", platform: "linux", provider: "linux_procfs", pid: 8120,
  bootIdentity: "12345678-1234-1234-1234-123456789abc", startIdentity: { kind: "proc_start_ticks", value: "18446744073709551615" } };

test("approved Linux identity is strict and preserves full u64 decimal ticks without numeric coercion", () => {
  assert.deepEqual(processObservationIdentitySchema.parse(JSON.parse(JSON.stringify(target))), target);
  assert.deepEqual(linuxProcessObservationIdentity({ providerIdentity: "LINUX_AGENT", processInstanceIdentity: target }, 8120), target);
  assert.equal(linuxProcessObservationIdentity({ providerIdentity: "LINUX_AGENT", processInstanceIdentity: target }, 8121), undefined);
  for (const value of ["0", "01", "-1", "1.5", "18446744073709551616", "NaN", 123]) {
    assert.equal(processObservationIdentitySchema.safeParse({ ...target, startIdentity: { kind: "proc_start_ticks", value } }).success, false);
  }
  for (const patch of [{ bootIdentity: undefined }, { bootIdentity: target.bootIdentity.toUpperCase() }, { provider: "windows_process_inventory" }, { extra: true }, { pid: 0 }]) {
    assert.equal(processObservationIdentitySchema.safeParse({ ...target, ...patch }).success, false);
  }
});

test("mixed process read model separates Linux exact instances, PID reuse and boots without changing Windows epoch identity", () => {
  const { buildEndpointActivity } = load("src/services/endpoint-intelligence/activity.ts");
  function event(id, ticks, eventType, occurredAt, boot = target.bootIdentity) {
    return { eventId: id, eventType, occurredAt, source: "insideer-eye-endpoint-agent", deviceId: "linux_fixture",
      truthState: "partial", severity: "informational", confidence: 90,
      process: { name: "fixture", pid: target.pid, startedAtEpochSeconds: 1800000000 },
      metadata: { providerIdentity: "LINUX_AGENT", processInstanceIdentity: { ...target, bootIdentity: boot, startIdentity: { kind: "proc_start_ticks", value: ticks } } } };
  }
  const events = [event("old_start", "100", "process_start", "2026-10-24T11:00:00.000Z"),
    event("old_stop", "100", "process_stop", "2026-10-24T11:01:00.000Z"),
    event("new_start", target.startIdentity.value, "process_start", at),
    { eventId: "windows_start", eventType: "process_start", occurredAt: at, truthState: "provider_observed", severity: "informational", confidence: 90,
      source: "insideer-eye-endpoint-agent", process: { name: "fixture.exe", pid: 9000, startedAtEpochSeconds: 1800000000 }, metadata: {} }];
  const result = buildEndpointActivity(events);
  assert.equal(result.currentProcesses.length, 2);
  assert.deepEqual(result.currentProcesses.find((item) => item.pid === 8120).instanceIdentity, target);
  assert.equal(result.currentProcesses.find((item) => item.pid === 9000).startedAtEpochSeconds, 1800000000);
  const malformed = event("missing", "200", "process_start", at); delete malformed.metadata.processInstanceIdentity.bootIdentity;
  assert.equal(buildEndpointActivity([malformed]).currentProcesses.length, 0);
  const changedBoot = event("new_boot", "100", "process_start", at, "aaaaaaaa-1234-1234-1234-123456789abc");
  assert.equal(buildEndpointActivity([events[0], changedBoot]).currentProcesses.length, 2);
});

test("Linux limitations and raw semantics survive endpoint projection", () => {
  const { buildEndpointActivity } = load("src/services/endpoint-intelligence/activity.ts");
  const file = { eventId: "file_fixture", eventType: "file_created", occurredAt: at, source: "insideer-eye-endpoint-agent", severity: "informational", confidence: 90,
    truthState: "partial", file: { pathHash: "a".repeat(64), extension: "txt" }, metadata: { providerIdentity: "LINUX_AGENT", provider: "linux_watched_path_reconciliation", rawEventType: "file_create", operationSemantics: "observed_snapshot_difference", copyCausality: "UNAVAILABLE", removableDeviceIdentity: "UNAVAILABLE" } };
  const socket = { ...file, eventId: "socket_fixture", eventType: "network_listener", file: undefined,
    destination: { localIp: "127.0.0.1", localPort: 1234, direction: "listener", protocol: "tcp" },
    metadata: { providerIdentity: "LINUX_AGENT", provider: "linux_proc_net_fallback", provenance: "AGENT_DERIVED" } };
  const result = buildEndpointActivity([file, socket]);
  assert.equal(result.fileOperations[0].copyCausality, "UNAVAILABLE");
  assert.equal(result.fileOperations[0].observationProvider, "linux_watched_path_reconciliation");
  assert.equal(result.networkConnections[0].provenance, "AGENT_DERIVED");
  assert.equal(result.networkConnections[0].state, "listener");
});

test("both session surfaces consume the shared truth projection; Linux response controls remain blocked", () => {
  for (const file of ["src/features/agents/components/agent-detail-overview-sensors.tsx", "src/components/operational/endpoint-control-user-context-panel.tsx"]) {
    assert.match(readFileSync(file, "utf8"), /sessionPresenceView|sessionView/);
  }
  assert.match(readFileSync("src/components/operational/endpoint-control-workspace.tsx", "utf8"), /agentRemoteActionsAllowed\(selection.agent\)/);
  assert.match(readFileSync("src/features/agents/components/agent-detail-overview-sensors.tsx", "utf8"), /Windows SCM transitions reconciled with WTS/);
});
