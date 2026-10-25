import fs from "node:fs";

let passed = 0;
let failed = 0;
const read = (path) => fs.readFileSync(path, "utf8");
const check = (name, condition) => {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.error(`FAIL ${name}`); }
};

const contract = read("src/repositories/insider-risk.repository.ts");
const postgres = read("src/repositories/postgres-insider-risk/telemetry-processing-store.ts");
const adapter = read("src/repositories/postgres-insider-risk.repository.ts");
const ingestion = read("src/services/insider-risk/ingestion.service.ts");
const recovery = read("src/services/insider-risk/telemetry-recovery.service.ts");
const development = read("src/repositories/development-insider-risk.repository.ts");
const integration = read("tests/integration/phase0c1-telemetry-clock-source.test.mjs");

check("EVT-004 repository contract accepts lease duration", contract.includes("token: string; leaseMs: number") && !contract.includes("leaseUntil: string"));
check("EVT-004 PostgreSQL claim derives expiry from database now", postgres.includes("processing_lease_until=now() + (${leaseMs} * interval '1 millisecond')"));
check("EVT-004 PostgreSQL renewal derives expiry from database now", (postgres.match(/processing_lease_until=now\(\) \+ \(\$\{leaseMs\} \* interval '1 millisecond'\)/g) ?? []).length >= 2);
check("EVT-004 canonical expiry comparison uses database now", postgres.includes("processing_lease_until <= now()"));
check("EVT-004 ingestion supplies duration rather than wall-clock deadline", ingestion.includes("leaseMs: TELEMETRY_PROCESSING_LEASE_MS") && !ingestion.includes("Date.now() + TELEMETRY_PROCESSING_LEASE_MS"));
check("EVT-004 PostgreSQL adapter preserves duration contract", adapter.includes("token: string; leaseMs: number") && !adapter.includes("leaseUntil: string"));
check("EVT-004 development adapter derives local deadline from duration", development.includes("telemetryLeaseDeadlineIso(input.leaseMs)"));
check("EVT-004 recovery routing lease uses database time", recovery.includes("lease_until=now() + (${LEASE_MS} * interval '1 millisecond')"));
check("EVT-004 retry release time uses database time", recovery.includes("available_at=greatest(available_at, now() + (${RELEASE_DELAY_MS} * interval '1 millisecond'))"));
check("EVT-004 retry routing availability uses database time", postgres.includes("now() + (${delayMs} * interval '1 millisecond')"));
check("EVT-004 PostgreSQL skew/reclaim regression suite exists", integration.includes("app clock behind") && integration.includes("app clock ahead") && integration.includes("stale owner") && integration.includes("terminal processing truth"));

console.log(`Phase 0C.1 clock-safe lease audit: ${passed}/${passed + failed} PASS`);
if (failed) process.exit(1);
