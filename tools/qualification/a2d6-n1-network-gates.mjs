import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import assert from "node:assert/strict";

const [evidence, buildRoot, linuxFixture] = process.argv.slice(2);
assert.equal(process.versions.node, "22.16.0");
for (const location of [evidence, buildRoot, linuxFixture]) assert.ok(path.isAbsolute(location) && !path.resolve(location).startsWith(process.cwd() + path.sep));
mkdirSync(evidence, { recursive: true });
const manifest = "modules/network-sensor/sensor-source/crates/insideer-network-sensor/Cargo.toml";
const env = { ...process.env, TEMP: buildRoot, TMP: buildRoot, CARGO_TARGET_DIR: path.join(buildRoot, "network-target"),
  N1_PROFILE_FIXTURE_OUTPUT: path.join(evidence, "network-producer-v2-fixture.json"),
  N1_DASHBOARD_RECEIPT_INPUT: path.join(evidence, "network-producer-v2-receipt.json"),
  DATABASE_URL: "", DATABASE_RUNTIME_URL: "", DATABASE_READ_URL: "", DATABASE_SCHEDULER_URL: "", DATABASE_PROVIDER_ADMIN_URL: "" };
delete env.INSIDEER_NETWORK_SENSOR_QUALIFICATION_ENABLED;
const cargo = (operation, rest = []) => ["cargo", ["+1.97.1", operation, "--manifest-path", manifest, ...rest]];
const node = (args) => [process.execPath, args];
const jobs = [
  ["fmt", ...cargo("fmt", ["--all", "--", "--check"])],
  ["check", ...cargo("check", ["--all-targets", "--locked", "--offline"])],
  ["clippy", ...cargo("clippy", ["--all-targets", "--locked", "--offline", "--", "-D", "warnings"])],
  ["rust-fixture", ...cargo("test", ["--locked", "--offline", "--test", "n1_delivery", "profile_identity_and_generated_fixture_are_deterministic"])],
  ["producer-contract", ...node(["tools/qualification/a2d6-n1-producer-contract.mjs", env.N1_PROFILE_FIXTURE_OUTPUT, env.N1_DASHBOARD_RECEIPT_INPUT])],
  ["rust-all", ...cargo("test", ["--all-targets", "--locked", "--offline"])],
  ["retained-validator", ...node(["--experimental-strip-types", "--test", "modules/network-sensor/backend-integration/tests/unit/*.test.ts"])],
  ["linux-contract", ...node(["tools/qualification/a2d6-l1-contract.mjs", linuxFixture])],
  ["sql-static", ...node(["tools/qualification/a2d6-n1-sql-audit.mjs"])],
];
const records = [];
for (const [name, executable, args] of jobs) {
  const started = Date.now(), result = spawnSync(executable, args, { env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const log = (result.stdout ?? "") + (result.stderr ?? "") + (result.error ? String(result.error) : "");
  writeFileSync(path.join(evidence, `${name}.log`), log);
  const record = { name, exitCode: result.status ?? -1, seconds: (Date.now() - started) / 1000,
    logSha256: createHash("sha256").update(log).digest("hex") };
  if (name === "rust-all") record.suites = [...log.matchAll(/test result: (\w+)\. (\d+) passed; (\d+) failed; (\d+) ignored/gu)].map((match) => ({ state: match[1], passed: Number(match[2]), failed: Number(match[3]), ignored: Number(match[4]) }));
  records.push(record); console.log(JSON.stringify(record));
  writeFileSync(path.join(evidence, "network-gates.json"), JSON.stringify({ complete: records.length === jobs.length, passed: records.every((row) => row.exitCode === 0), evidenceClass: "DETERMINISTIC_BEHAVIORAL_AND_STATIC", records }, null, 2) + "\n");
  if (record.exitCode !== 0) process.exit(1);
}
assert.ok(readFileSync(env.N1_DASHBOARD_RECEIPT_INPUT).length);
