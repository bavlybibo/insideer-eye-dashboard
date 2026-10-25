import test from "node:test";
import assert from "node:assert/strict";
import { auditNetworkSql } from "../../tools/qualification/a2d6-n1-sql-audit.mjs";
import { selectDeployableMigrations } from "../../database/migration-selection.mjs";
import { readFileSync, readdirSync } from "node:fs";

test("N1 source-only migration has seven independently scoped tables, closed FKs, unique indexes and FORCE RLS declarations", () => {
  const result = auditNetworkSql(); assert.equal(result.state, "PASS_STATIC_ONLY");
  assert.equal(result.migrationApplied, false); assert.equal(result.rlsLive, "BLOCKED");
});

test("N1 staged 048 is excluded from normal migrations; 047 readiness stays unchanged and unknown migrations fail closed", () => {
  const authority = JSON.parse(readFileSync("database/schema-head.json", "utf8"));
  const files = readdirSync("database/migrations").filter((name) => name.endsWith(".sql"));
  const deployable = selectDeployableMigrations(files, authority);
  assert.equal(deployable.length, 47); assert.equal(deployable.at(-1), "047_a2d4_p1_file_policy_v1.sql");
  assert.ok(!deployable.includes("048_independent_network_domain.sql"));
  assert.throws(() => selectDeployableMigrations([...files, "049_unapproved.sql"], authority));
  assert.throws(() => selectDeployableMigrations(files, { ...authority, sourceOnlyMigrations: ["047_a2d4_p1_file_policy_v1.sql"] }));
});
