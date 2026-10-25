import { readFileSync } from "node:fs";
import { sourceLoader } from "./load-source-module.mjs";

export const at = "2026-10-24T12:00:00.000Z";
export const scope = { tenantId: "tenant_fixture", organizationId: "organization_fixture", environmentId: "environment_fixture" };
export const epoch = "generation:12345678-1234-1234-1234-123456789abc";
export const common = JSON.parse(readFileSync("modules/network-sensor/contracts/proposed/network-common-v1.schema.json", "utf8"));
export const catalog = JSON.parse(readFileSync("contracts/iam-permission-catalog-v1.json", "utf8"));
export function flow() { return JSON.parse(readFileSync("modules/network-sensor/fixtures/network-flow-v1.json", "utf8")); }
export function dns() { return JSON.parse(readFileSync("modules/network-sensor/fixtures/dns-observation-v1.json", "utf8")); }
export function tls() { return JSON.parse(readFileSync("modules/network-sensor/fixtures/tls-observation-v1.json", "utf8")); }
export function record(kind) {
  const base = flow();
  for (const key of ["flowId", "source", "destination", "protocol", "applicationProtocol", "direction", "firstSeen", "lastSeen", "durationMilliseconds", "bytesSourceToDestination", "bytesDestinationToSource", "packetsSourceToDestination", "packetsDestinationToSource", "connectionState"]) delete base[key];
  base.recordType = kind; base.observationId = `observation_${kind}_fixture_001`;
  base.observedAt = at; base.quality.observedAt = at;
  if (kind === "asset") return { ...base, assetId: "asset_fixture_001", identityState: "provisional", classification: "unknown", classificationConfidence: 0, firstSeen: at, lastSeen: at, ipAddresses: ["192.0.2.10"], macAddresses: [], hostnames: [], observedServices: [], protocols: [], relatedEndpointState: "unknown" };
  if (kind === "detection") return { ...base, detectionId: "detection_fixture_001", ruleId: "NET-SCAN-001", ruleVersion: "1.0.0", title: "Synthetic scan control", severity: "high", score: 70, evidenceIds: [flow().observationId], matchedFacts: ["Synthetic connection-rate control"], completeness: "simulated", missingEvidence: [] };
  if (kind === "sensor_health") return { ...base, capabilities: [], sourceStates: { conn: "active" }, queueDepth: 0, queueUtilizationPercent: 0, parseFailures: 0, droppedRecords: 0, lastSourceRecordAt: at, lastSuccessfulIngestAt: at, clockSkewSeconds: 0, sensorVersion: "0.1.0" };
  if (kind === "correlation") return { ...base, provenance: "correlated", correlationId: "correlation_fixture_001", networkObservationId: flow().observationId, state: "correlated", method: "ip_and_time", confidence: 40, evidenceIds: [flow().observationId], windowStart: at, windowEnd: at };
  throw new Error("Unknown synthetic record");
}

export function networkTestContext(overrides = {}) {
  const state = { sensors: new Map(), credentials: new Map(), observations: new Map(), capsules: new Map(), batches: new Map(), audit: [], requests: new Map(), writes: 0 };
  let grants = new Set(["network.observations.ingest", "network.sensor.heartbeat"]);
  let principalState = "ACTIVE";
  let failPersistence = false;
  let tail = Promise.resolve();
  const authorize = async (request) => {
    const permission = catalog.permissions.find((row) => row.id === request.permission);
    return { decisionId: "synthetic_decision", ...load("src/services/iam/authorization-core.ts").evaluateTargetAuthorization(request, {
      principal: { id: "principal_network_fixture", kind: "SERVICE", state: principalState },
      membership: { id: "membership_fixture", state: "ACTIVE", authority_revision: 1 }, scopeAllowed: true, permission,
      assignments: { has_assignment: true, has_current_assignment: true, permission_granted: grants.has(request.permission) },
    }) };
  };
  const load = sourceLoader({
    "../../modules/network-sensor/contracts/proposed/network-common-v1.schema.json": common,
    "@/services/iam/authorization.service": { authorizeTarget: authorize },
    "@/lib/api/auth": { authorizeApi: async () => ({ ok: false, status: 401 }) },
    "@/repositories/network-sensor/postgres.repository": { postgresNetworkSensorRepository: { transaction() { throw new Error("Live PostgreSQL is forbidden in N1 deterministic tests"); } } },
    ...overrides,
  });
  const { issueNetworkCredential } = load("src/lib/network-sensor/credentials.ts");
  const policy = { enabled: true, retainForSeconds: 3600, maximumRows: 1000, maximumBytes: 10_000_000, expiryJobVersion: "1", legalHold: "disabled" };
  const registration = { ...scope, sensorId: "sensor_fixture_01", provider: "independent_network_sensor", sensorVersion: "0.1.0", principalId: "principal_network_fixture", state: "ACTIVE", maximumRequestsPerMinute: 60,
    retention: Object.fromEntries(["normalized_observation", "flow_summary", "dns_metadata", "tls_metadata", "passive_asset", "detection", "sensor_health", "correlation"].map((key) => [key, { ...policy }])) };
  const issued = issueNetworkCredential(registration, "ACTIVE", new Date(Date.parse(at) - 1000), 3600);
  state.sensors.set(registration.sensorId, structuredClone(registration));
  state.credentials.set(issued.credential.keyId, structuredClone(issued.credential));
  const sameScope = (item, requested) => ["tenantId", "organizationId", "environmentId"].every((key) => item[key] === requested[key]);
  const repository = {
    async transaction(requestedScope, work) {
      let release; const previous = tail; tail = new Promise((resolve) => { release = resolve; }); await previous;
      const before = structuredClone(state);
      const unit = {
        async getSensor(id) { const item = state.sensors.get(id); return item && sameScope(item, requestedScope) ? structuredClone(item) : null; },
        async getCredential(sensorId, keyId) {
          const item = state.credentials.get(keyId), sensor = state.sensors.get(sensorId);
          return item && sensor && item.sensorId === sensorId && sameScope(item, requestedScope) ? { ...structuredClone(item), state: sensor.state, retention: sensor.retention } : null;
        },
        async saveSensor(item) { state.sensors.set(item.sensorId, structuredClone(item)); },
        async saveCredential(item) { state.credentials.set(item.keyId, structuredClone(item)); },
        async revokeCredential(sensorId, id, now) { for (const item of state.credentials.values()) if (item.sensorId === sensorId && item.id === id && sameScope(item, requestedScope)) item.revokedAt = now; },
        async hasPendingRotation(sensorId, predecessorId, now) { return [...state.credentials.values()].some((item) => item.sensorId === sensorId && sameScope(item, requestedScope) && item.kind === "ROTATION_PENDING" && item.replacesCredentialId === predecessorId && !item.revokedAt && Date.parse(item.expiresAt)>Date.parse(now) && Date.parse(item.overlapEndsAt)>Date.parse(now)); },
        async consumeRequestBudget(sensorId, maximum) { const count = state.requests.get(sensorId) ?? 0; if (count >= maximum) return false; state.requests.set(sensorId, count + 1); return true; },
        async audit(...references) { state.audit.push(references); },
        async getBatch(sensorId, batchId) { return state.batches.get(JSON.stringify([requestedScope.tenantId, requestedScope.organizationId, requestedScope.environmentId, sensorId, batchId])) ?? null; },
        async getObservations(sensorId, ids) { return [...state.observations.values()].filter((item) => sameScope(item.identity, requestedScope) && item.identity.sensorId === sensorId && ids.includes(item.sourceIdentity.observationId)); },
        async getOriginalObservations(sensorId, sourceEpoch, ids) { return [...state.observations.values()].filter((item) => sameScope(item.identity, requestedScope) && item.identity.sensorId === sensorId && item.sourceIdentity.sourceEpochId === sourceEpoch && ids.includes(item.record.observationId)); },
        async getUsage() {
          const usage = new Map();
          for (const item of state.observations.values()) if (sameScope(item.identity, requestedScope)) for (const recordClass of item.recordClasses) {
            const row = usage.get(recordClass) ?? { recordClass, rows: 0, bytes: 0 }; row.rows++; row.bytes += item.retainedBytes; usage.set(recordClass, row);
          }
          for (const item of state.batches.values()) if (sameScope(item.identity, requestedScope)) for (const recordClass of item.classes) {
            const row = usage.get(recordClass) ?? { recordClass, rows: 0, bytes: 0 }; row.rows++; row.bytes += item.retainedBytes; usage.set(recordClass, row);
          }
          return [...usage.values()];
        },
        async insertObservations(items) { if (failPersistence) throw new Error("Synthetic storage rejection"); for (const item of items) { state.observations.set(item.observation.sourceIdentity.observationId, structuredClone(item.observation)); state.capsules.set(item.observation.sourceIdentity.observationId, structuredClone(item.evidenceCapsules)); state.writes++; } },
        async saveBatch(identity, digest, receipt, expiresAt, classes, retainedBytes) { state.batches.set(JSON.stringify([identity.tenantId, identity.organizationId, identity.environmentId, identity.sensorId, receipt.batchId]), { digest, receipt: structuredClone(receipt), identity, expiresAt, classes, retainedBytes }); },
      };
      try { return await work(unit); }
      catch (error) { for (const key of Object.keys(state)) state[key] = before[key]; throw error; }
      finally { release(); }
    },
  };
  const digest = load("src/lib/network-sensor/identity.ts").networkDigest;
  const batch = (records = [flow()], batchId = "batch_fixture_001", sourceEpochId = epoch) => ({
    identityVersion: "network-observation-v2", sourceEpochId,
    envelope: { schemaVersion: "1.0", batchId, sensorId: registration.sensorId, scope: structuredClone(scope), generatedAt: at, observations: structuredClone(records) },
    sourceRecords: records.map((item, ordinal) => ({ ordinal, sourceRecordSha256: digest(item), ...(item.recordType === "detection" ? { evaluatedAt: at } : {}) })),
  });
  const handler = (kind = "observations", configuration = { enabled: true, maximumBodyBytes: 2 * 1024 * 1024, productionRegistered: false }) => load("src/services/network-sensor/producer-handler.ts").createNetworkProducerHandler(kind, {
    repository: () => repository, authorize, now: () => new Date(at), configuration: () => configuration,
  });
  const request = (body, token = issued.token, extraHeaders = {}) => new Request("http://127.0.0.1/api/network-sensor/v1/observations/batches", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...extraHeaders }, body: JSON.stringify(body) });
  return { state, load, registration, issued, repository, authorize, batch, handler, request, setGrants(value) { grants = new Set(value); }, setPrincipalState(value) { principalState = value; }, failPersistence() { failPersistence = true; } };
}
