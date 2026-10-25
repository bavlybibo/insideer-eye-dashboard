/**
 * Integration tests: producer batch dispositions, dedupe, pagination, and
 * consumer handlers against a disposable PostgreSQL instance with the
 * PROPOSED migration applied. Requires DATABASE_URL (see RUN_AND_TEST.md §6).
 * Skipped (not failed) when no database is configured.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const skip = DATABASE_URL === "";

import { before } from "node:test";
before(async () => {
  if (!DATABASE_URL) return;
  const { default: postgres } = await import("postgres");
  const admin = postgres(DATABASE_URL, { max: 1 });
  await admin`truncate insideer_network.observation, insideer_network.ingestion_batch, insideer_network.sensor_credential, insideer_network.sensor cascade`;
  await admin.end({ timeout: 1 });
});


function flowRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "1.0",
    recordType: "flow",
    observationId: "network-observation_0123456789abcdef",
    sensorId: "sensor_integration_01",
    scope: { tenantId: "tenant_it", organizationId: "org_it", environmentId: "env_it" },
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

test("batch ingest classifies accepted/duplicate/scope-mismatch per item", { skip }, async () => {
  const { default: postgres } = await import("postgres");
  const { PostgresNetworkRepository } = await import("../../src/repository.ts");
  const { handleObservationsBatch, handleSensorRegister } = await import("../../src/api.ts");
  const sql = postgres(DATABASE_URL, { max: 2 });
  try {
    const repository = new PostgresNetworkRepository(sql);
    const authenticatedScope = { tenantId: "tenant_it", organizationId: "org_it", environmentId: "env_it" };
    await handleSensorRegister(repository, {
      authenticatedScope,
      sensorId: "sensor_integration_01",
      providerId: "zeek.conn",
      capabilities: ["network.ingest.flow.v1"],
    });

    const body = {
      schemaVersion: "1.0",
      batchId: "batch_it_00000001",
      sensorId: "sensor_integration_01",
      scope: authenticatedScope,
      generatedAt: "2026-01-15T10:21:00.000Z",
      observations: [
        flowRecord(),
        // same source identity -> duplicate disposition
        flowRecord(),
        // foreign scope -> permanent rejection with SCOPE_MISMATCH
        flowRecord({
          observationId: "network-observation_foreignscope01",
          flowId: "network-flow_foreignscope01",
          scope: { tenantId: "tenant_other", organizationId: "org_it", environmentId: "env_it" },
        }),
      ],
    };
    const first = await handleObservationsBatch(repository, { authenticatedScope, body });
    assert.equal(first.status, 200);
    const counts = (first.body as { counts: Record<string, number> }).counts;
    assert.equal(counts.accepted, 1, `expected 1 accepted, got ${JSON.stringify(first.body)}`);
    assert.equal(counts.duplicate, 1);
    assert.equal(counts.permanent_rejection, 1);

    // Replaying the same batch: duplicate, never double counted.
    const replay = await handleObservationsBatch(repository, { authenticatedScope, body });
    const replayCounts = (replay.body as { counts: Record<string, number> }).counts;
    assert.equal(replayCounts.accepted, 0);
    // Both identical records replay as duplicates; the foreign-scope record
    // is rejected before storage on every attempt.
    assert.equal(replayCounts.duplicate, 2);
    assert.equal(replayCounts.permanent_rejection, 1);

    // Body scope diverging from credential scope: whole envelope fails.
    const mismatch = await handleObservationsBatch(repository, {
      authenticatedScope,
      body: { ...body, scope: { tenantId: "tenant_other", organizationId: "org_it", environmentId: "env_it" } },
    });
    assert.equal(mismatch.status, 403);
    assert.equal((mismatch.body as { error: { code: string } }).error.code, "SCOPE_MISMATCH");
  } finally {
    await sql.end({ timeout: 1 });
  }
});

test("consumer listing is paginated, stable, and scope-bound", { skip }, async () => {
  const { default: postgres } = await import("postgres");
  const { PostgresNetworkRepository } = await import("../../src/repository.ts");
  const { handleObservationsBatch, handleListObservations } = await import("../../src/api.ts");
  const sql = postgres(DATABASE_URL, { max: 2 });
  try {
    const repository = new PostgresNetworkRepository(sql);
    const authenticatedScope = { tenantId: "tenant_it", organizationId: "org_it", environmentId: "env_list" };
    await repository.registerSensor({
      scope: authenticatedScope,
      sensorId: "sensor_integration_01",
      providerId: "zeek.conn",
      capabilities: [],
    });
    const records = Array.from({ length: 7 }, (_, index) =>
      flowRecord({
        scope: authenticatedScope,
        observationId: `network-observation_page${String(index).padStart(12, "0")}`,
        flowId: `network-flow_page${String(index).padStart(12, "0")}`,
        sourceRecordId: `CPage${String(index).padStart(9, "0")}`,
        observedAt: `2026-01-15T10:2${index}:00.000Z`,
      }),
    );
    await handleObservationsBatch(repository, {
      authenticatedScope,
      body: {
        schemaVersion: "1.0",
        batchId: "batch_it_00000002",
        sensorId: "sensor_integration_01",
        scope: authenticatedScope,
        generatedAt: "2026-01-15T10:21:00.000Z",
        observations: records,
      },
    });
    const page1 = await handleListObservations(repository, {
      authenticatedScope,
      recordType: "flow",
      page: "1",
      pageSize: "5",
    });
    assert.equal(page1.status, 200);
    const page1Body = page1.body as { pagination: { total: number; nextPage?: number }; items: unknown[] };
    assert.equal(page1Body.pagination.total, 7);
    assert.equal(page1Body.items.length, 5);
    assert.equal(page1Body.pagination.nextPage, 2);
    const page2 = await handleListObservations(repository, {
      authenticatedScope,
      recordType: "flow",
      page: "2",
      pageSize: "5",
    });
    const page2Body = page2.body as { items: unknown[] };
    assert.equal(page2Body.items.length, 2);

    // Different environment sees nothing (scope-bound).
    const other = await handleListObservations(repository, {
      authenticatedScope: { tenantId: "tenant_it", organizationId: "org_it", environmentId: "env_other" },
      recordType: "flow",
      page: "1",
      pageSize: "50",
    });
    assert.equal((other.body as { pagination: { total: number } }).pagination.total, 0);

    // pageSize above 250 is rejected.
    const oversized = await handleListObservations(repository, {
      authenticatedScope,
      recordType: "flow",
      page: "1",
      pageSize: "251",
    });
    assert.equal(oversized.status, 400);
  } finally {
    await sql.end({ timeout: 1 });
  }
});
