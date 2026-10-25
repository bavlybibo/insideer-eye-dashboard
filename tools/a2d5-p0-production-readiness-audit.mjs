import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { selectDeployableMigrations } from "../database/migration-selection.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const schemaHead = JSON.parse(read("database/schema-head.json"));
const migrations = selectDeployableMigrations(readdirSync(new URL("../database/migrations", import.meta.url))
  .filter((name) => name.endsWith(".sql"))
  .sort(), schemaHead);

assert.equal(migrations.length, schemaHead.migrationCount, "schema-head migration count drifted");
assert.equal(migrations.at(-1), schemaHead.latestMigration, "schema-head latest migration drifted");

const config = read("scripts/check-production-config.mjs");
assert.match(config, /validateEnvironmentBoundary/u);
assert.match(config, /environmentProfile\?\.tlsRequired/u);
assert.match(config, /DATABASE_URL is an owner\/migration credential/u);
assert.match(config, /requires DATABASE_SSL=verify-full/u);

const migrationRunner = read("scripts/migrate-database.mjs");
assert.match(migrationRunner, /pg_advisory_lock/u);
assert.match(migrationRunner, /pg_advisory_unlock/u);

const roleBootstrap = read("scripts/bootstrap-database-roles.mjs");
assert.match(roleBootstrap, /insideer_runtime/u);
assert.match(roleBootstrap, /nobypassrls/u);
assert.match(roleBootstrap, /insideer_scheduler/u);
assert.match(roleBootstrap, /bypassrls/u);
assert.match(roleBootstrap, /runtime-role-grants\.sql/u);
assert.match(roleBootstrap, /scheduler-role-grants\.sql/u);

const readiness = read("src/platform/runtime/readiness.ts");
for (const check of ["runtime-role", "migration", "rls", "scheduler", "telemetry-recovery-backlog", "authentication-authority"]) {
  assert.ok(readiness.includes(`id: "${check}"`), `readiness check missing: ${check}`);
}

const compose = read("docker-compose.yml");
assert.match(compose, /postgres:16-alpine@sha256:/u);
assert.match(compose, /cap_drop: \["ALL"\]/u);
assert.match(compose, /no-new-privileges:true/u);
assert.match(compose, /bootstrap-roles:/u);
assert.match(compose, /grant-roles:/u);
assert.match(compose, /grant-roles:\s*\n\s*condition: service_completed_successfully/gu);
assert.match(compose, /scheduler:[\s\S]*healthcheck:\s*\n\s*disable: true/u);

const dockerfile = read("Dockerfile");
assert.match(dockerfile, /USER insideer/u);
assert.match(dockerfile, /HEALTHCHECK/u);
assert.match(dockerfile, /STOPSIGNAL SIGTERM/u);

console.log("A2D5 P0 production-readiness source audit passed.");
