import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { networkTestContext } from "../../tests/network-sensor-fixtures.mjs";

const [fixturePath, receiptPath] = process.argv.slice(2);
if (!fixturePath || !receiptPath) throw new Error("Actual Rust fixture and external receipt output required");
const fixtureBytes = readFileSync(fixturePath);
const fixture = JSON.parse(fixtureBytes);
const expectedIds = JSON.parse(readFileSync(fixturePath.replace(/\.json$/, ".identities.json"), "utf8"));
const context = networkTestContext();
const response = await context.handler()(context.request(fixture));
assert.equal(response.status, 200);
const receipt = await response.json();
assert.deepEqual(receipt.dispositions.map((item) => item.observationId), expectedIds);
assert.equal(context.state.observations.size, fixture.envelope.observations.length);
for (const stored of context.state.observations.values()) {
  assert.equal(stored.sourceClass, "NETWORK_SENSOR");
  assert.equal(stored.record.truthState, "simulated");
  assert.equal("agentId" in stored.identity, false);
  assert.equal("deviceId" in stored.identity, false);
}
const retry = await context.handler()(context.request(fixture));
assert.equal(retry.status, 200); assert.equal(context.state.writes, expectedIds.length);
writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
const result = { result: "PASS", evidenceClass: "DETERMINISTIC_BEHAVIORAL", synthetic: true,
  fixtureSha256: createHash("sha256").update(fixtureBytes).digest("hex"),
  exactRustDashboardObservationIds: expectedIds, parser: "actual N1 schema", handler: "actual producer handler",
  database: "IN_MEMORY_TRANSACTION_PORT_ONLY", endpointAgents: 0, replayWrites: context.state.writes,
  receiptSha256: createHash("sha256").update(readFileSync(receiptPath)).digest("hex") };
writeFileSync(path.join(path.dirname(receiptPath), "PRODUCER_CONTRACT.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
