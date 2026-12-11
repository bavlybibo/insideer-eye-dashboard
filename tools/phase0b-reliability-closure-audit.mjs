import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
const check = (label, condition) => {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failures.push(label);
    console.log(`FAIL  ${label}`);
  }
};

const migration033 = await read("database/migrations/033_truth_release_telemetry_processing.sql");
const migration034 = await read("database/migrations/034_phase0b_telemetry_recovery.sql");
const recovery = await read("src/services/insider-risk/telemetry-recovery.service.ts");
const telemetryStore = await read("src/repositories/postgres-insider-risk/telemetry-store.ts");
const telemetryProcessingStore = await read(
  "src/repositories/postgres-insider-risk/telemetry-processing-store.ts",
);
const schedulerGrants = await read("database/scheduler-role-grants.sql");
const runner = await read("runtime/scheduled-hunt-runner.mjs");
const route = await read("src/app/api/internal/telemetry/recovery/run/route.ts");
const telemetryService = await read("src/services/agent-control-plane/telemetry.service.ts");
const telemetryTypes = await read("src/types/agent-control-plane/commands.ts");
const telemetryContract = await read("src/types/telemetry-contract.ts");
const remediation = await read("src/services/remediation/remediation-verification.ts");
const fabricAdapters = await read("src/services/data-fabric/source-adapters.ts");
const fabricSync = await read("src/services/data-fabric/sync.ts");
const health = await read("src/services/soc/platform-health.service.ts");
const backfill = await read("tools/phase0b/backfill-telemetry-processing.mjs");
const openapi = await read("openapi/insideer-eye-api.yaml");
const dbScopeTest = await read("tests/integration/phase0b-scope-reuse.test.mjs");
const truthTests = await read("tests/unit/phase0b-reliability-truth.test.mjs");

check(
  "033 is schema-first and contains no unbounded historical INSERT..SELECT backfill",
  !/insert\s+into\s+telemetry_processing_state[\s\S]*select[\s\S]*from\s+telemetry_events/i.test(migration033),
);
check(
  "034 creates a minimal recovery routing index",
  migration034.includes("telemetry_processing_recovery_index") &&
    migration034.includes("internal_routing") &&
    !/record\s+jsonb|payload\s+jsonb|metadata\s+jsonb/i.test(migration034),
);
check(
  "recovery worker claims with SKIP LOCKED and a bounded lease",
  recovery.includes("for update skip locked") && recovery.includes("LEASE_MS") && recovery.includes("lease_until"),
);
check(
  "recovery worker re-enters tenant-scoped runtime processing",
  recovery.includes("recoverTelemetryEvent(scope, lease.eventId)") &&
    telemetryStore.includes("telemetry_processing_recovery_index"),
);
check(
  "runtime removes terminal events from recovery routing",
  telemetryProcessingStore.includes("markTelemetryProcessingSucceeded") &&
    telemetryProcessingStore.includes("delete from telemetry_processing_recovery_index") &&
    telemetryProcessingStore.includes("state='processed'"),
);
check(
  "scheduler only receives telemetry recovery routing-table access",
  schedulerGrants.includes("grant select, update on table telemetry_processing_recovery_index") &&
    !schedulerGrants.includes("grant select, update on table telemetry_events"),
);
check(
  "platform scheduler invokes telemetry recovery independently of Agent redelivery",
  runner.includes("TELEMETRY_RECOVERY_SCHEDULER_URL") && runner.includes("/api/internal/telemetry/recovery/run"),
);
check(
  "internal recovery endpoint requires scheduler authentication",
  route.includes("authenticatePlatformScheduler") && route.includes("runTelemetryRecovery"),
);
check(
  "event batch response is additive v1.1 with per-event outcomes",
  telemetryTypes.includes('schemaVersion: "1.1"') &&
    telemetryTypes.includes("AgentEventBatchOutcome") &&
    telemetryTypes.includes('"retryable_failure"') &&
    telemetryTypes.includes('"permanent_rejection"'),
);
check(
  "unsupported well-formed telemetry schema is retry-safe rather than quarantined",
  telemetryService.includes("isWellFormedUnsupportedTelemetryEventSchemaVersion") &&
    telemetryService.includes('"EVENT_SCHEMA_UNSUPPORTED"') &&
    telemetryService.includes('retryable ? "retryable_failure" : "permanent_rejection"') &&
    /"Event schema is not supported by this control-plane version; retry after a compatibility update\."\s*,\s*true\s*,?\s*\)/u.test(telemetryService) &&
    telemetryContract.includes("/^\\d+\\.\\d+$/"),
);
check(
  "malformed event must have durable event or transport identity",
  telemetryService.includes("could not be mapped safely to its durable queue identity") &&
    telemetryService.includes("transportSequence"),
);
check(
  "remediation requires fresh exact target evidence after a verification boundary",
  remediation.includes("remediationInventoryVerificationTruth") &&
    remediation.includes("verificationBoundary:") &&
    remediation.includes("observedAt:") &&
    remediation.includes("targetVersion:") &&
    remediation.includes("rebootRequired:"),
);
check(
  "Graph and Google polling consume persisted continuation state",
  (fabricAdapters.match(/sameOriginContinuationUrl\(connector\.baseUrl, connector\.cursor/g) ?? []).length >= 2 &&
    fabricAdapters.includes('if (connector.cursor) params.set("pageToken", connector.cursor)'),
);
check(
  "connector checkpoint advances last-success only on complete source traversal",
  fabricSync.includes("markSuccessNow: checkpoint.markSuccess") &&
    fabricSync.includes('checkpoint.complete ? "sync.succeeded" : "sync.page_succeeded"'),
);
check(
  "Platform Health exposes telemetry backlog/recovery truth",
  health.includes("activeBacklog") &&
    health.includes("expiredLeases") &&
    health.includes("permanentRejections") &&
    health.includes("lastSuccessfulRecoveryAt"),
);
check(
  "historical backfill is bounded, resumable and scope-specific",
  backfill.includes("PHASE0B_BACKFILL_BATCH_SIZE") &&
    backfill.includes("PHASE0B_BACKFILL_MAX_BATCHES") &&
    backfill.includes("PHASE0B_BACKFILL_TENANT_ID") &&
    backfill.includes("on conflict (tenant_id,event_id) do nothing"),
);
check(
  "OpenAPI includes the telemetry recovery scheduler endpoint",
  openapi.includes("/internal/telemetry/recovery/run:"),
);
check(
  "scope-reuse runtime test exists for pooled transaction-local RLS",
  dbScopeTest.includes("rollback") && dbScopeTest.includes("pool") && dbScopeTest.includes("scope"),
);
check(
  "Phase 0B unit truth tests cover stale verification, continuation and schema compatibility",
  truthTests.includes("stale pre-action inventory") &&
    truthTests.includes("connector cursor") &&
    truthTests.includes("unsupported well-formed telemetry schema"),
);

if (failures.length) {
  console.error(`\nPhase 0B reliability source audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} Phase 0B reliability source checks passed.`);
