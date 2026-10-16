import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(path, "utf8");

test("Phase 0 hunting customer operations are explicitly RLS-scoped", () => {
  const source = read("src/services/agent-hunting.service.ts");
  assert.match(source, /withRlsScope\(sql, scope/);
  assert.match(source, /insert into hunting_query_runs/);
  assert.doesNotMatch(source, /const rows = await sql<.*telemetry_events/s);
  assert.doesNotMatch(source, /await sql`\s*insert into hunting_query_runs/s);
});

test("Phase 0 duplicate telemetry can recover incomplete downstream processing", () => {
  const ingestion = read("src/services/insider-risk/ingestion.service.ts");
  const incident = read("src/services/insider-risk/incident-orchestrator.ts");
  const migration = read("database/migrations/033_truth_release_telemetry_processing.sql");
  assert.match(ingestion, /getTelemetryProcessingState/);
  assert.match(ingestion, /claimTelemetryProcessing/);
  assert.match(ingestion, /markTelemetryProcessingRetryableFailure/);
  assert.match(ingestion, /telemetry\.processing_recovered/);
  assert.doesNotMatch(ingestion, /if \(!inserted\.created\)[\s\S]{0,500}return/);
  assert.doesNotMatch(incident, /if \(existing\) return existing/);
  assert.match(migration, /telemetry_processing_state/);
  assert.match(migration, /force row level security/i);
});

test("Phase 0 processing failures are not mislabeled as validation failures", () => {
  const service = read("src/services/agent-control-plane/telemetry.service.ts");
  assert.match(service, /PROCESSING_RETRYABLE/);
  assert.match(service, /disposition: "retry"/);
});

test("Phase 0 table default cannot claim observed zero without source evidence", () => {
  const table = read("src/components/ui/data-table.tsx");
  assert.match(table, /state="unknown"/);
  assert.match(table, /did not receive enough source-state evidence/);
});
