// Explicitly synthetic, deterministic read-model data. No credentials, database,
// packet capture or producer requests. Imported only by tests/isolated QA app.
import fixtureFlow from "../../modules/network-sensor/fixtures/network-flow-v1.json";
import fixtureDns from "../../modules/network-sensor/fixtures/dns-observation-v1.json";
import fixtureTls from "../../modules/network-sensor/fixtures/tls-observation-v1.json";
import { networkDigest, networkSourceIdentity, canonicalNetworkJson } from "@/lib/network-sensor/identity";
import { composeNetworkWorkspace } from "@/lib/network-workspace/compose";
import { buildLiveNetwork } from "@/services/operational-views.service";
import { buildLiveNetworkSensors } from "@/services/operational-network.service";
import type { EndpointSnapshot } from "@/services/endpoint-snapshot.service";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { NetworkIdentity, NetworkReadObservation, NetworkRecord } from "@/types/network-sensor";

export const workspaceFixtureAt = "2026-10-25T12:00:00.000Z";
export const workspaceFixtureScope = { tenantId: "tenant_fixture", organizationId: "organization_fixture", environmentId: "environment_fixture" };
const now = new Date(workspaceFixtureAt), scope = workspaceFixtureScope;
const agent = (id: string, device: string, hostname: string): ManagedAgentRecord => ({ ...scope, id, deviceId: device, hostname,
  enrollmentId: `enrollment_${id}`, os: id === "agent_linux_fixture" ? "linux" : "windows", architecture: "x64", channel: "preview", version: id === "agent_linux_fixture" ? "0.1.1" : "0.20.0-beta.5", latestVersion: "fixture",
  status: "attention", enabled: true, healthScore: 0, firstConnectedAt: workspaceFixtureAt, lastHeartbeatAt: workspaceFixtureAt,
  policyId: "policy_fixture", policyVersion: "1", policyState: "acknowledged", telemetryState: "streaming", queuedTelemetryEvents: 0,
  departmentId: "department_fixture", departmentName: "Synthetic lab", siteId: "site_fixture", siteName: "Synthetic lab", owner: "Fixture", installationSource: "manual",
  capabilities: ["network_attribution"], sensorStates: [{ id: "network_attribution", state: "active", supported: true, lastObservedAt: workspaceFixtureAt }],
  integrityState: "unknown", createdAt: workspaceFixtureAt, updatedAt: workspaceFixtureAt });
function endpointSnapshot(): EndpointSnapshot {
  return { agents: [agent("agent_windows_fixture", "device_windows_fixture", "Windows fixture"), agent("agent_linux_fixture", "device_linux_fixture", "Linux fixture")],
    events: ["windows", "linux"].map((os) => ({ ...scope, eventId: `endpoint_${os}_fixture`, schemaVersion: "2.0", occurredAt: workspaceFixtureAt, ingestedAt: workspaceFixtureAt,
      source: os === "windows" ? "windows_ip_helper_fixture" : "linux_procfs_fixture", eventType: "network_connection", deviceId: `device_${os}_fixture`,
      severity: "low", truthState: "simulated", privacyClassification: "operational", confidence: 50, correlationId: `fixture_${os}`, metadata: {},
      process: { name: os === "windows" ? "browser-fixture.exe" : "curl-fixture", pid: os === "windows" ? 4100 : 5100 },
      destination: { ip: "198.51.100.20", remotePort: 443, localIp: "192.0.2.10", localPort: 52144, protocol: "tcp", direction: "outbound", addressScope: "public" } })),
    incidents: [], observedAt: workspaceFixtureAt } as EndpointSnapshot;
}
export function networkWorkspaceFixtureRecords(flowCopies = 0) {
  const base = (input: unknown) => {
    const value = structuredClone(input) as NetworkRecord;
    value.scope = { ...scope }; value.observedAt = workspaceFixtureAt; value.ingestedAt = workspaceFixtureAt; value.quality.observedAt = workspaceFixtureAt;
    value.truthState = "simulated"; return value;
  };
  const flow = base(fixtureFlow), dns = base(fixtureDns), tls = base(fixtureTls);
  if (flow.recordType !== "flow") throw new Error("Expected fixture flow");
  flow.firstSeen = workspaceFixtureAt; flow.lastSeen = workspaceFixtureAt;
  const common = { schemaVersion: "1.0" as const, observationId: "observation_fixture_pending", sensorId: flow.sensorId, scope: { ...scope }, sourceType: "synthetic" as const,
    sourceRecordId: "synthetic_fixture_pending", observedAt: workspaceFixtureAt, ingestedAt: workspaceFixtureAt, truthState: "simulated" as const, provenance: "network_observed" as const, quality: { ...flow.quality } };
  const asset: NetworkRecord = { ...common, observationId: "asset_observation_fixture", assetId: "passive_unmanaged_fixture", recordType: "asset", identityState: "provisional", classification: "unknown", classificationConfidence: 0,
    firstSeen: workspaceFixtureAt, lastSeen: workspaceFixtureAt, ipAddresses: ["192.0.2.50"], macAddresses: [], hostnames: ["passive-fixture.invalid"], observedServices: [], protocols: ["tcp"], relatedEndpointState: "unknown" };
  const correlation: NetworkRecord = { ...common, observationId: "correlation_observation_fixture", provenance: "correlated", recordType: "correlation", correlationId: "correlation_fixture_001", networkObservationId: flow.observationId,
    endpointId: "unverified_endpoint_claim", state: "correlated", method: "ip_and_time", confidence: 45, evidenceIds: [flow.observationId], windowStart: workspaceFixtureAt, windowEnd: workspaceFixtureAt };
  const health = (suffix: string, stale: boolean, degraded: boolean): NetworkRecord => {
    const observed = stale ? "2026-10-25T11:50:00.000Z" : workspaceFixtureAt;
    return { ...common, sensorId: `sensor_${suffix}_fixture`, observationId: `health_${suffix}_fixture`, recordType: "sensor_health", observedAt: observed,
      quality: { ...common.quality, observedAt: observed, providerState: degraded ? "degraded" : "active" }, capabilities: [], sourceStates: { conn: degraded ? "degraded" : "active" },
      queueDepth: degraded ? 90 : 0, queueUtilizationPercent: degraded ? 90 : 0, parseFailures: degraded ? 2 : 0, droppedRecords: degraded ? 1 : 0,
      lastSourceRecordAt: observed, lastSuccessfulIngestAt: workspaceFixtureAt, clockSkewSeconds: 0, sensorVersion: "0.1.0" };
  };
  const detections = ["NET-RARE-DEST-001", "NET-SCAN-001", "NET-DNS-BURST-001", "NET-BEACON-001"].map((ruleId, index): NetworkRecord => ({ ...common,
    recordType: "detection", observationId: `detection_observation_fixture_${index}`, detectionId: `det_fixture_${index}`, ruleId, ruleVersion: "1.0.0",
    title: ["Rare outbound destination", "High connection rate", "DNS failure burst", "Beacon-like periodic connection"][index], severity: "medium", score: 50,
    evidenceIds: [flow.observationId], matchedFacts: ["Deterministic synthetic observation threshold"], completeness: "simulated", missingEvidence: [] }));
  const additionalFlows = Array.from({ length: flowCopies }, (_, index) => ({ ...structuredClone(flow), observationId: `paged_flow_observation_${index}`, sourceRecordId: `paged_flow_record_${index}` }));
  return [flow, dns, tls, asset, correlation, health("fresh", false, false), health("stale", true, false), health("degraded", false, true), ...detections, ...additionalFlows].map((record, index): NetworkReadObservation => {
    const identity: NetworkIdentity = { ...scope, sensorId: record.sensorId, sensorVersion: "0.1.0", provider: "independent_network_sensor", principalId: "private_service_fixture_do_not_render", credentialId: "private_credential_fixture_do_not_render" };
    const evaluatedAt = record.recordType === "detection" ? workspaceFixtureAt : undefined;
    const sourceIdentity = networkSourceIdentity(identity, record, { sourceEpochId: "generation:12345678-1234-1234-1234-123456789abc", streamKind: ({ flow: "conn", tls: "ssl", sensor_health: "health" } as Record<string,string>)[record.recordType] ?? record.recordType,
      sourceRecordIdentity: canonicalNetworkJson([index, record.sourceRecordId]), sourceRecordSha256: networkDigest(record) });
    return { identity, record, sourceIdentity, canonicalSha256: networkDigest({ record, evaluatedAt }), evaluatedAt, receivedAt: workspaceFixtureAt,
      expiresAt: "2026-10-25T13:00:00.000Z", recordClasses: ["normalized_observation"], retainedBytes: 2048,
      sourceClass: record.recordType === "correlation" ? "CORRELATED" : "NETWORK_SENSOR", evidenceAvailability: record.recordType === "detection" || record.recordType === "correlation" ? "ORIGINALS_AVAILABLE" : "NOT_APPLICABLE" };
  });
}
export function createNetworkWorkspaceFixture(scene = "mixed") {
  const snapshot = endpointSnapshot(), data = buildLiveNetwork(snapshot), sensors = buildLiveNetworkSensors(snapshot.agents);
  const rows = networkWorkspaceFixtureRecords(scene === "paged" ? 45 : 0);
  const endpoint = { state: "AVAILABLE" as const, rows: data.paths };
  const network = { state: "AVAILABLE" as const, rows, correlationState: "AVAILABLE" as const };
  if (scene === "disabled") Object.assign(network, { state: "DISABLED", rows: [] });
  if (scene === "not-configured") Object.assign(network, { state: "NOT_CONFIGURED", rows: [] });
  if (scene === "no-data") Object.assign(network, { state: "NO_DATA", rows: [] });
  if (scene === "stale") Object.assign(network, { rows: rows.filter((item) => item.record.observationId === "health_stale_fixture") });
  if (scene === "degraded") Object.assign(network, { rows: rows.filter((item) => item.record.observationId === "health_degraded_fixture") });
  if (scene === "network-failure") Object.assign(network, { state: "UNAVAILABLE", rows: [] });
  if (scene === "correlation-failure") Object.assign(network, { correlationState: "UNAVAILABLE" });
  if (scene === "loading") Object.assign(network, { state: "LOADING", rows: [] });
  if (scene === "agent-failure") Object.assign(endpoint, { state: "UNAVAILABLE", rows: [] });
  if (scene === "empty" || scene === "server-error") { Object.assign(endpoint, { state: "UNAVAILABLE", rows: [] }); Object.assign(network, { state: scene === "empty" ? "NOT_CONFIGURED" : "UNAVAILABLE", rows: [] }); }
  if (scene === "malformed") Object.assign(rows[0].record, { unexpectedSecretMaterial: "must_not_render" });
  if (scene === "adapter-rejected") { const item = rows.find((row) => row.record.recordType === "detection"); if (item) item.evidenceAvailability = "CAPSULE_ONLY"; }
  const model = composeNetworkWorkspace(scope, endpoint, network, { connections: true, sensors: true, evidence: true }, now);
  return { model, data, sensors, directory: { users: [] }, synthetic: true as const, scene };
}
