/**
 * Unit tests for the strict validators — closed schemas, bounds, scope
 * binding. Run: npm run test:unit (no database required).
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  assertScopeMatch,
  validateEnvelope,
  validateRecord,
  ValidationError,
} from "../../src/validation.ts";

function flowRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "1.0",
    recordType: "flow",
    observationId: "network-observation_0123456789abcdef",
    sensorId: "sensor_unit_test_01",
    scope: { tenantId: "t1", organizationId: "o1", environmentId: "e1" },
    sourceType: "zeek",
    sourceRecordId: "CUid00000001",
    observedAt: "2026-01-15T10:20:30.125Z",
    ingestedAt: "2026-01-15T10:20:31.125Z",
    truthState: "simulated",
    provenance: "network_observed",
    quality: {
      providerId: "zeek.conn",
      providerState: "active",
      collectionMode: "simulated",
      coverage: "partial",
      coverageScope: "test",
      lossCounter: 0,
      restartCounter: 0,
      observedAt: "2026-01-15T10:20:30.125Z",
    },
    flowId: "network-flow_0123456789abcdef",
    source: { ip: "192.0.2.10", port: 52144 },
    destination: { ip: "198.51.100.20", port: 443 },
    protocol: "tcp",
    direction: "outbound",
    firstSeen: "2026-01-15T10:20:30.125Z",
    lastSeen: "2026-01-15T10:20:31.500Z",
    durationMilliseconds: 1375,
    bytesSourceToDestination: 800,
    bytesDestinationToSource: 4200,
    packetsSourceToDestination: 9,
    packetsDestinationToSource: 12,
    ...overrides,
  };
}

test("valid flow record passes strict validation", () => {
  const record = validateRecord(flowRecord());
  assert.equal(record.recordType, "flow");
});

test("unknown field is rejected (closed schema)", () => {
  assert.throws(() => validateRecord(flowRecord({ vendorBlob: { x: 1 } })), ValidationError);
});

test("unknown recordType is rejected", () => {
  assert.throws(() => validateRecord(flowRecord({ recordType: "netflow" })), ValidationError);
});

test("port above 65535 is rejected", () => {
  assert.throws(
    () => validateRecord(flowRecord({ destination: { ip: "198.51.100.20", port: 70000 } })),
    ValidationError,
  );
});

test("bad RFC3339 timestamp is rejected", () => {
  assert.throws(() => validateRecord(flowRecord({ observedAt: "yesterday" })), ValidationError);
});

test("schemaVersion other than 1.0 is UNSUPPORTED_SCHEMA", () => {
  try {
    validateRecord(flowRecord({ schemaVersion: "2.0" }));
    assert.fail("must throw");
  } catch (error) {
    if (!(error instanceof ValidationError)) {
      throw error;
    }
    assert.equal(error.code, "UNSUPPORTED_SCHEMA");
  }
});

test("envelope with more than 1000 observations is rejected", () => {
  const observations = Array.from({ length: 1001 }, (_, index) =>
    flowRecord({ sourceRecordId: `C${String(index).padStart(11, "0")}`, observationId: `network-observation_${String(index).padStart(16, "0")}` }),
  );
  assert.throws(
    () =>
      validateEnvelope({
        schemaVersion: "1.0",
        batchId: "batch_0123456789",
        sensorId: "sensor_unit_test_01",
        scope: { tenantId: "t1", organizationId: "o1", environmentId: "e1" },
        generatedAt: "2026-01-15T10:21:00.000Z",
        observations,
      }),
    ValidationError,
  );
});

test("valid envelope passes and unknown envelope fields are rejected", () => {
  const envelope = validateEnvelope({
    schemaVersion: "1.0",
    batchId: "batch_0123456789",
    sensorId: "sensor_unit_test_01",
    scope: { tenantId: "t1", organizationId: "o1", environmentId: "e1" },
    generatedAt: "2026-01-15T10:21:00.000Z",
    observations: [flowRecord()],
  });
  assert.equal(envelope.observations.length, 1);
  assert.throws(() =>
    validateEnvelope({
      schemaVersion: "1.0",
      batchId: "batch_0123456789",
      sensorId: "sensor_unit_test_01",
      scope: { tenantId: "t1", organizationId: "o1", environmentId: "e1" },
      generatedAt: "2026-01-15T10:21:00.000Z",
      observations: [],
      extra: true,
    }),
  );
});

test("body scope must exactly match authenticated scope", () => {
  assert.throws(
    () =>
      assertScopeMatch(
        { tenantId: "t1", organizationId: "o1", environmentId: "e1" },
        { tenantId: "t1", organizationId: "o1", environmentId: "e2" },
      ),
    /SCOPE_MISMATCH|scope/,
  );
});

test("error code set is closed at ten", async () => {
  const { API_ERROR_CODES } = await import("../../src/contracts.ts");
  assert.equal(API_ERROR_CODES.length, 10);
});
