import assert from "node:assert/strict";
import test from "node:test";
import { networkTestContext, record, flow, at } from "../network-sensor-fixtures.mjs";

test("N1 explicit Network detection mapping passes the unchanged V1 hash/identity/parser without endpoint entities", () => {
  const c = networkTestContext();
  const source = record("detection");
  const identity = c.load("src/lib/network-sensor/credentials.ts").networkIdentityFor(c.issued.credential);
  const { adaptNetworkDetection, networkEvidenceFieldClassification } = c.load("src/lib/network-sensor/evidence-adapter.ts");
  const result = adaptNetworkDetection(identity, source, { evaluatedAt: at, immutableSourceSha256: "a".repeat(64), originalObservationIds: source.evidenceIds });
  const contract = c.load("src/lib/detection-evidence-v1.ts");
  assert.equal(contract.validateDetectionEvidenceV1(result.evidence).ok, true);
  assert.equal(result.evidence.dataset, "network.detection"); assert.equal(result.evidence.createdAt, at);
  assert.equal(result.evidence.truthState, "simulated"); assert.equal(result.evidence.completeness, "simulated");
  assert.deepEqual(result.evidence.entityIds, []); assert.deepEqual(result.evidence.screenshotEvidenceIds, []);
  assert.equal(result.evidence.agentSessionId, undefined); assert.equal(result.evidence.causalityId, undefined);
  assert.equal(result.alertPromotion, "DISABLED");
  for (const key of Object.keys(result.evidence)) assert.ok(Object.hasOwn(networkEvidenceFieldClassification, key), key);
  assert.equal(networkEvidenceFieldClassification.screenshotEvidenceIds, "PROHIBITED");
});

test("N1 approved adapter-only correction preserves original offline reasons and derives exactly current V1 reasons", () => {
  const c = networkTestContext(); const source = record("detection");
  source.truthState = "provider_observed"; source.completeness = "provider_limited";
  source.quality.providerState = "offline"; source.quality.coverage = "full"; source.missingEvidence = ["source_offline_specific_reason"];
  const adapter = c.load("src/lib/network-sensor/evidence-adapter.ts");
  const identity = c.load("src/lib/network-sensor/credentials.ts").networkIdentityFor(c.issued.credential);
  const result = adapter.adaptNetworkDetection(identity, source, { evaluatedAt: at, immutableSourceSha256: "a".repeat(64), originalObservationIds: source.evidenceIds });
  assert.deepEqual(result.originalNetworkReasons, ["source_offline_specific_reason"]);
  assert.deepEqual(result.evidence.missingEvidence, ["provider_degraded"]);
  assert.equal(result.evidence.completeness, "provider_limited");
  assert.equal(c.load("src/lib/detection-evidence-v1.ts").validateDetectionEvidenceV1(result.evidence).ok, true);
});

test("N1 adapter rejects unrepresentable limitations, absent original evidence, oversized/duplicate factors and replay promotion", () => {
  const c = networkTestContext(); const source = record("detection");
  const { adaptNetworkDetection } = c.load("src/lib/network-sensor/evidence-adapter.ts");
  const identity = c.load("src/lib/network-sensor/credentials.ts").networkIdentityFor(c.issued.credential);
  for (const mutate of [
    (s) => { s.matchedFacts = Array.from({ length: 33 }, (_, i) => `factor_${i}`); },
    (s) => { s.matchedFacts = ["same", "same"]; },
    (s) => { s.matchedFacts = ["é".repeat(257)]; },
    (s) => { s.evidenceIds = ["missing_original"]; },
    (s) => { s.truthState = "provider_observed"; s.completeness = "partial"; s.quality.coverage = "full"; s.missingEvidence = ["unrepresentable_specific_reason"]; },
    (s) => { s.truthState = "provider_observed"; s.quality.collectionMode = "replay"; },
    (s) => { s.truthState = "provider_observed"; s.quality.collectionMode = "simulated"; },
  ]) {
    const bad = structuredClone(source); mutate(bad);
    assert.throws(() => adaptNetworkDetection(identity, bad, { evaluatedAt: at, immutableSourceSha256: "a".repeat(64), originalObservationIds: source.evidenceIds }));
  }
});

test("N1 detection/correlation retain scoped minimized source capsules and never create alerts", async () => {
  const c = networkTestContext();
  const response = await c.handler()(c.request(c.batch([flow(), record("detection"), record("correlation")])));
  assert.equal(response.status, 200); assert.equal(c.state.observations.size, 3);
  const detection = [...c.state.observations.values()].find((item) => item.record.recordType === "detection");
  assert.equal(detection.evaluatedAt, at);
  const capsule = c.state.capsules.get(detection.sourceIdentity.observationId)[0];
  assert.equal(capsule.originalObservationId, flow().observationId); assert.match(capsule.observationId, /^network-observation-v2_/);
  assert.equal("record" in capsule, false); assert.equal("packetPayload" in capsule, false);
  const correlated = [...c.state.observations.values()].find((item) => item.record.recordType === "correlation");
  assert.equal(correlated.sourceClass, "CORRELATED"); assert.equal(correlated.record.state, "correlated");
  const bad = record("correlation"); bad.state = "provider_verified";
  assert.equal((await c.handler()(c.request(c.batch([bad], "batch_bad_correlation")))).status, 422);
});

test("N1 source evidence must exist once in exact sensor generation; ambiguous/absent originals are rejected", async () => {
  const c = networkTestContext();
  assert.equal((await c.handler()(c.request(c.batch([record("detection")])))).status, 422);
  const first = c.batch([flow(), flow()], "batch_distinct_ordinals");
  assert.equal((await c.handler()(c.request(first))).status, 200);
  assert.equal((await c.handler()(c.request(c.batch([record("detection")], "batch_ambiguous_evidence")))).status, 422);
});

test("N1 one-use bootstrap is consumed atomically; replay cannot issue another credential", async () => {
  const c = networkTestContext(); const { issueNetworkCredential } = c.load("src/lib/network-sensor/credentials.ts");
  const bootstrap = issueNetworkCredential(c.registration, "BOOTSTRAP", new Date(Date.parse(at) - 1000), 600);
  c.state.credentials.set(bootstrap.credential.keyId, bootstrap.credential);
  const handler = c.handler("enroll");
  const request = () => c.request({ sensorVersion: "0.1.0" }, bootstrap.token);
  const [first, second] = await Promise.all([handler(request()), handler(request())]);
  assert.deepEqual([first.status, second.status].sort(), [201, 401]);
  assert.equal(c.state.credentials.get(bootstrap.credential.keyId).consumedAt, at);
});

test("N1 credential rotation has bounded overlap and acknowledgement revokes predecessor", async () => {
  const c = networkTestContext();
  const lifecycle = c.load("src/services/network-sensor/credential-lifecycle.service.ts");
  const credentials = c.load("src/lib/network-sensor/credentials.ts");
  const currentSecret = credentials.parseNetworkCredentialToken(c.issued.token).secret;
  const result = await lifecycle.stageNetworkCredentialRotation(c.repository, c.issued.credential, currentSecret, new Date(at), 3600, c.authorize);
  assert.equal(Date.parse(result.overlapEndsAt) - Date.parse(at), 300_000);
  const next = c.load("src/lib/network-sensor/credentials.ts").parseNetworkCredentialToken(result.token);
  const pending = c.state.credentials.get(next.locator.keyId);
  assert.equal(pending.kind, "ROTATION_PENDING");
  await lifecycle.acknowledgeNetworkCredentialRotation(c.repository, pending, next.secret, new Date(at));
  assert.equal(c.state.credentials.get(c.issued.credential.keyId).revokedAt, at);
  assert.equal(c.state.credentials.get(next.locator.keyId).kind, "ACTIVE");
  assert.equal((await c.handler()(c.request(c.batch(), c.issued.token))).status, 401);
  assert.equal((await c.handler()(c.request(c.batch(), result.token))).status, 200);
});

test("N1 unacknowledged rotation expires without revoking predecessor; wrong-secret acknowledgements fail", async () => {
  const c = networkTestContext(); const credentials = c.load("src/lib/network-sensor/credentials.ts");
  const lifecycle = c.load("src/services/network-sensor/credential-lifecycle.service.ts");
  const currentSecret = credentials.parseNetworkCredentialToken(c.issued.token).secret;
  const staged = await lifecycle.stageNetworkCredentialRotation(c.repository, c.issued.credential, currentSecret, new Date(at), 3600, c.authorize);
  await assert.rejects(() => lifecycle.stageNetworkCredentialRotation(c.repository, c.issued.credential, currentSecret, new Date(at), 3600, c.authorize));
  const parsed = credentials.parseNetworkCredentialToken(staged.token), pending = c.state.credentials.get(parsed.locator.keyId);
  await assert.rejects(() => lifecycle.acknowledgeNetworkCredentialRotation(c.repository, pending, "synthetic_wrong_secret", new Date(at)));
  const after = new Date(Date.parse(at)+300_001);
  assert.equal(credentials.networkCredentialMatches(pending, parsed.secret, after, "INGEST"), false);
  assert.equal(credentials.networkCredentialMatches(c.state.credentials.get(c.issued.credential.keyId), currentSecret, after, "INGEST"), true);
});

test("N1 receipt ledger is quota-accounted, including new batch IDs containing only existing observations", async () => {
  const c = networkTestContext();
  c.state.sensors.get(c.registration.sensorId).retention.flow_summary.maximumRows = 2;
  assert.equal((await c.handler()(c.request(c.batch()))).status, 200);
  assert.equal((await c.handler()(c.request(c.batch([flow()], "batch_new_receipt_only")))).status, 429);
  assert.equal(c.state.batches.size, 1); assert.equal(c.state.writes, 1);
});
