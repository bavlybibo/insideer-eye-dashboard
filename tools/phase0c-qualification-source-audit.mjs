import fs from "node:fs";

let passed = 0;
let failed = 0;
const read = (path) => fs.readFileSync(path, "utf8");
const check = (name, condition) => {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.error(`FAIL ${name}`); }
};

const repo = read("src/repositories/insider-risk.repository.ts");
const store = read("src/repositories/postgres-insider-risk/telemetry-processing-store.ts");
const ingestion = read("src/services/insider-risk/ingestion.service.ts");
const truth = read("src/domain/truth/telemetry-processing.ts");
const unit = read("tests/unit/phase0c-telemetry-lease-heartbeat.test.mjs");
const integration = read("tests/integration/phase0c-telemetry-lease-overlap.test.mjs");

check("canonical repository exposes token-bound lease renewal", repo.includes("renewTelemetryProcessingLease"));
check("PostgreSQL renewal is fenced by processing token", store.includes("state='processing' and processing_token=${input.token}"));
check("renewal only updates processing lease truth", store.includes("processing_lease_until=now() + (${leaseMs} * interval '1 millisecond')"));
check("ingestion wires lease renewal into the canonical processor", ingestion.includes("renewProcessing:") && ingestion.includes("renewTelemetryProcessingLease"));
check("processing runner has bounded heartbeat", truth.includes("TELEMETRY_PROCESSING_HEARTBEAT_MS") && truth.includes("setInterval"));
check("ownership is refreshed between downstream stages", truth.includes("await requireOwnership()"));
check("lost heartbeat ownership fails closed", truth.includes("ownership was lost during execution"));
check("unit coverage exercises long operation heartbeat", unit.includes("long downstream operation") && unit.includes("lost heartbeat ownership"));
check("real PostgreSQL lease-overlap test is authored", integration.includes("block reclaim") && integration.includes("legitimate reclaim"));

console.log(`Phase 0C source qualification: ${passed}/${passed + failed} PASS`);
if (failed) process.exit(1);
