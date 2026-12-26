import fs from "node:fs/promises";

let passed = 0;
const checks = [];
const read = (path) => fs.readFile(path, "utf8");
const check = (name, ok) => {
  checks.push({ name, ok: Boolean(ok) });
  if (ok) passed += 1;
};

const [migration, store, ingestion, verifier, backfill, agentTelemetry] = await Promise.all([
  read("database/migrations/035_phase0b1_processing_ownership.sql"),
  read("src/repositories/postgres-insider-risk/telemetry-processing-store.ts"),
  read("src/services/insider-risk/ingestion.service.ts"),
  read("src/services/remediation/remediation-verification.ts"),
  read("tools/phase0b/backfill-telemetry-processing.mjs"),
  read("src/services/agent-control-plane/telemetry.service.ts"),
]);
check(
  "EVT-002 canonical ledger has token and lease columns",
  migration.includes("processing_token") && migration.includes("processing_lease_until"),
);
check(
  "EVT-002 claim is atomic and excludes terminal truth",
  store.includes("state in ('pending','retryable_failure','legacy_unknown')") &&
    store.includes("state='processing' and processing_token=${input.token}"),
);
check(
  "EVT-002 completion is ownership-bound",
  store.includes("markTelemetryProcessingSucceeded") && store.includes("processing_token=${input.token}"),
);
check(
  "EVT-002 retry failure is ownership-bound",
  store.includes("markTelemetryProcessingRetryableFailure") && store.includes("state='retryable_failure'"),
);
check(
  "EVT-002 ingestion participates in canonical claim",
  ingestion.includes("claimTelemetryProcessing") &&
    ingestion.includes("markTelemetryProcessingSucceeded") &&
    ingestion.includes("markTelemetryProcessingRetryableFailure"),
);
check(
  "EVT-002 active duplicate is retry-safe to Agent",
  /"PROCESSING_ALREADY_ACTIVE"\s*,\s*"Event processing is already active; retry delivery later\."\s*,\s*true\s*,?\s*\)/u.test(agentTelemetry) && agentTelemetry.includes('retryable ? "retryable_failure" : "permanent_rejection"'),
);
check(
  "REM-002 requested_at is not a successful verification fallback",
  !verifier.includes("requested_at") && verifier.includes("finished_at"),
);
check(
  "REM-002 only execution-complete target states are eligible",
  verifier.includes('["verifying", "reboot_pending"].includes(targetRow.state)'),
);
check(
  "DB-002 tool requires explicit runtime role URL",
  backfill.includes("DATABASE_RUNTIME_URL") && !backfill.includes('required("DATABASE_URL")'),
);
check(
  "DB-002 tool sets transaction-local tenant scope",
  backfill.includes("set_config('app.tenant_id'") && backfill.includes("set_config('app.environment_id'"),
);
check("DB-002 tool rejects BYPASSRLS/superuser", backfill.includes("role.bypass_rls || role.superuser"));
check(
  "DB-002 tool supports dry-run/preflight",
  backfill.includes("PHASE0B_BACKFILL_DRY_RUN") && backfill.includes('state: "preflight"'),
);
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"} ${item.name}`);
console.log(`Phase 0B.1 source audit: ${passed}/${checks.length} passed.`);
if (passed !== checks.length) process.exitCode = 1;
