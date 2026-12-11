import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { validateEnvironmentBoundary } from "../../deployment/environment-contract.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("A2D5 environment authority separates qualification and production", () => {
  const production = {
    NODE_ENV: "production",
    INSIDEER_ENVIRONMENT: "production",
    NEXT_PUBLIC_APP_ENV: "production",
    DETECTION_EFFICACY_HARNESS_TOKEN: "must-not-cross-the-boundary",
  };
  assert.match(validateEnvironmentBoundary(production, { strict: true }).join("\n"), /qualification-only/u);

  const qualification = { ...production, INSIDEER_ENVIRONMENT: "qualification", NEXT_PUBLIC_APP_ENV: "qualification" };
  assert.deepEqual(validateEnvironmentBoundary(qualification, { strict: true }), []);
});

test("A2D5 strict configuration rejects unknown product-scoped switches", () => {
  const errors = validateEnvironmentBoundary(
    {
      NODE_ENV: "production",
      INSIDEER_ENVIRONMENT: "production",
      NEXT_PUBLIC_APP_ENV: "production",
      AGENT_UNSAFE_FALLBACK: "true",
    },
    { strict: true },
  );
  assert.match(errors.join("\n"), /unknown product-scoped configuration/u);
});

test("A2D5 production database transport requires verified TLS", () => {
  const checker = read("scripts/check-production-config.mjs");
  const client = read("src/repositories/postgres-insider-risk/client.ts");
  assert.match(checker, /requires DATABASE_SSL=verify-full/u);
  assert.match(client, /DATABASE_SSL === "verify-full" \? "verify-full"/u);
  assert.match(read("deployment/runtime.env.example"), /DATABASE_SSL="verify-full"/u);
});

test("A2D5 schema authority and migration lock are source-bound", () => {
  const head = JSON.parse(read("database/schema-head.json"));
  const migrations = read("scripts/migrate-database.mjs");
  const readiness = read("src/platform/runtime/readiness.ts");
  const files = readdirSync(new URL("../../database/migrations/", import.meta.url))
    .filter((name) => /^\d{3}_.+\.sql$/u.test(name))
    .sort();
  assert.equal(head.latestMigration, files.at(-1));
  assert.equal(head.migrationCount, files.length);
  assert.ok(files.includes("048_behavior_intelligence.sql"));
  assert.ok(files.includes("049_behavior_actor_source_proof.sql"));
  assert.match(migrations, /pg_advisory_lock/u);
  assert.match(migrations, /schemaHead\.latestMigration/u);
  assert.match(readiness, /schemaHead\.latestMigration/u);
});

test("A2D5 runtime readiness includes scheduler and recovery backlog truth", () => {
  const readiness = read("src/platform/runtime/readiness.ts");
  const scheduler = read("runtime/scheduled-hunt-runner.mjs");
  const compose = read("docker-compose.yml");
  assert.match(readiness, /telemetry-recovery-backlog/u);
  assert.match(readiness, /instance_role='scheduler'/u);
  assert.match(readiness, /usableBreakGlassAccounts > 0/u);
  assert.match(readiness, /no active account matches a configured authentication tenant scope/u);
  assert.match(scheduler, /scheduler\.cycle_completed/u);
  assert.match(scheduler, /runtime-heartbeat/u);
  assert.match(compose, /PLATFORM_INSTANCE_ID: scheduler-a/u);
  const schedulerService = compose.slice(compose.indexOf("  scheduler:"));
  assert.match(schedulerService, /console:\s+condition: service_started/u);
  assert.doesNotMatch(schedulerService, /condition: service_healthy/u);
});

test("A2D5 qualification authentication is bound to the configured tenant scope", () => {
  const initializer = read("tools/qualification/initialize-a2d5-p0-environment.ps1");
  const checker = read("scripts/check-production-config.mjs");
  assert.match(initializer, /AUTH_TENANT_REGISTRY_JSON = \$tenantRegistry/u);
  assert.match(initializer, /environmentId = 'env_qualification'/u);
  assert.match(checker, /tenantHasBreakGlassAccount/u);
  assert.match(checker, /does not match any configured authentication tenant scope/u);
});

test("A2D5 container and recovery controls fail closed", () => {
  const dockerfile = read("Dockerfile");
  const compose = read("docker-compose.yml");
  const restore = read("TEST-RESTORE-DATABASE.ps1");
  assert.match(dockerfile, /USER insideer/u);
  assert.match(dockerfile, /HEALTHCHECK/u);
  assert.match(compose, /postgres:16-alpine@sha256:/u);
  assert.match(compose, /no-new-privileges:true/u);
  assert.match(restore, /schema-head\.json/u);
  assert.match(restore, /Critical table row parity failed/u);
  assert.match(restore, /tenant RLS coverage is incomplete/u);
});

test("A2D5.5 protected workspaces use deterministic UTC timestamps during hydration", () => {
  const entityGraph = read("src/features/soc/soc-entity-graph-workspace.tsx");
  const agents = read("src/features/agents/components/agent-management-workspace.tsx");
  const incidents = read("src/features/incidents/components/incident-center-workspace.tsx");
  const endpointControl = read("src/components/operational/endpoint-control-workspace.tsx");
  const alertsWorkspace = read("src/features/alerts/alerts-workspace.tsx");
  const alertsQueue = read("src/features/alerts/alerts-queue-table.tsx");
  const alertsRail = read("src/features/alerts/alerts-context-rail.tsx");
  assert.match(entityGraph, /formatUtcDateTime\(graph\.generatedAt\)/u);
  assert.doesNotMatch(entityGraph, /graph\.generatedAt\)\.toLocaleString/u);
  assert.match(agents, /return formatUtcDateTime\(date\)/u);
  assert.doesNotMatch(agents, /Intl\.DateTimeFormat\(undefined/u);
  assert.match(incidents, /formatUtcDateTime\(data\.metadata\.observedAt\)/u);
  assert.match(endpointControl, /return formatUtcDateTime\(date\)/u);
  assert.match(alertsWorkspace, /formatUtcDateTime\(initialData\.generatedAt\)/u);
  assert.match(alertsQueue, /compactAge\(alert\.lastObservedAt, referenceTime\)/u);
  assert.doesNotMatch(alertsQueue, /Date\.now\(\) - new Date\(value\)/u);
  assert.match(alertsRail, /formatUtcDateTime\(current\.lastObservedAt\)/u);
});

test("A2D5.5 detection detail fails closed when the API omits its rule", () => {
  const panel = read("src/features/soc/detection-rules-panel.tsx");
  const contract = read("src/features/soc/detection-rule-detail-contract.ts");
  assert.match(contract, /Rule detail response did not include a rule/u);
  assert.match(panel, /detail\?\.rule && detail\.rule\.id === selected\?\.id/u);
});
