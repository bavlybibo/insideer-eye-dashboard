import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function auditNetworkSql() {
  const directory = "database/migrations", files = readdirSync(directory).filter((file) => file.endsWith(".sql")).sort();
  const candidate = "048_independent_network_domain.sql", sql = readFileSync(`${directory}/${candidate}`, "utf8");
  assert.equal(files.at(-1), candidate); assert.ok(files.includes("047_a2d4_p1_file_policy_v1.sql"));
  const tables = [...sql.matchAll(/create table insideer_network\.(\w+) \(/gu)].map((match) => match[1]);
  assert.deepEqual(tables, ["sensor", "sensor_credential", "observation", "asset_identifier", "asset_observation", "endpoint_correlation", "ingestion_batch"]);
  const previous = files.filter((file) => file !== candidate).map((file) => readFileSync(`${directory}/${file}`, "utf8")).join("\n");
  assert.doesNotMatch(previous, /create\s+table\s+(?:if not exists\s+)?insideer_network\./iu);
  const indexes = [...sql.matchAll(/create index (\w+) /gu)].map((match) => match[1]);
  assert.equal(new Set(indexes).size, indexes.length);
  for (const index of indexes) assert.ok(!new RegExp(`create\\s+index\\s+(?:if not exists\\s+)?${index}\\b`, "iu").test(previous));
  for (const table of tables) {
    const block = sql.split(`create table insideer_network.${table} (`)[1].split("\n);")[0];
    for (const column of ["tenant_id", "organization_id", "environment_id"]) assert.ok(block.includes(`${column} text not null`));
    assert.ok(block.includes("primary key (tenant_id,organization_id,environment_id,"));
    assert.ok(sql.includes(`'${table}'`));
  }
  assert.match(sql, /enable row level security/); assert.match(sql, /force row level security/);
  assert.match(sql, /using \(insideer_scope_matches\(tenant_id,organization_id,environment_id\)\) with check \(insideer_scope_matches\(tenant_id,organization_id,environment_id\)\)/);
  for (const fk of sql.matchAll(/foreign key \(([^)]+)\)\s+references ([^(]+)\(([^)]+)\)/gu)) {
    const [local, target] = [fk[1].split(","), fk[3].split(",")];
    assert.equal(local.length, target.length);
    if (fk[2].trim() === "iam_principals") { assert.deepEqual(local, ["tenant_id", "principal_id"]); continue; }
    assert.deepEqual(local.slice(0, 4), ["tenant_id", "organization_id", "environment_id", "sensor_id"]);
    assert.deepEqual(target.slice(0, 4), local.slice(0, 4));
  }
  assert.doesNotMatch(sql, /references\s+(?:managed_agents|devices|users)|create role|partition by|grant .*insideer_scheduler/iu);
  assert.match(sql, /Forward repair only/); assert.match(sql, /revoke all on schema insideer_network from public/);
  assert.match(sql, /revoke update on insideer_network\.observation,insideer_network\.ingestion_batch/);
  const grants = readFileSync("database/runtime-role-grants.sql", "utf8");
  assert.match(grants, /grant usage on schema insideer_network to insideer_runtime/);
  return { state: "PASS_STATIC_ONLY", tables: tables.length, indexes: indexes.length, migrationApplied: false, databaseLive: "BLOCKED_ISOLATED_DATABASE_REQUIRED", sqlEngineSyntax: "NOT_RUN_NO_DISPOSABLE_TOOLING", rlsLive: "BLOCKED", transactionLive: "BLOCKED" };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) console.log(JSON.stringify(auditNetworkSql()));
