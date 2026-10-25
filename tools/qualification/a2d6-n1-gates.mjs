import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const [evidence, windowsRoot, fromGate] = process.argv.slice(2);
if (!evidence || !windowsRoot || process.versions.node !== "22.16.0") throw new Error("Pinned Node and external evidence/Windows authority root required");
const root = process.cwd();
if (readdirSync(root).some((file) => /^\.env(?:\.|$)/u.test(file) && !file.endsWith("example"))) throw new Error("Database-free N1 gates require no runtime environment files");
if (path.resolve(evidence).startsWith(root + path.sep)) throw new Error("Evidence must be external");
mkdirSync(evidence, { recursive: true });
const npm = path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js");
const scripts = ["runtime:check", "test:unit", "typecheck", "lint", "verify:quality", "iam-b1:oidc:audit", "a2d1:convergence:audit", "a2d4:p1:file-policy:audit", "a2d5:p0:production-readiness:audit", "a2d5:p1:release-assurance:audit", "a2d5:p1.25:support:audit", "build"];
const first = fromGate ? scripts.indexOf(fromGate) : 0;
if (first < 0) throw new Error("Unknown resumption gate");
const previous = fromGate ? JSON.parse(readFileSync(path.join(evidence, "dashboard-gates.json"), "utf8")) : null;
const records = previous ? previous.records.slice(0, first) : [];
if (records.length !== first || records.some((row, index) => row.exitCode !== 0 || row.gate !== scripts[index])) throw new Error("Previous gates are not complete/PASS");
if (previous) writeFileSync(path.join(evidence, `dashboard-gates-before-resume-${Date.now()}.json`), JSON.stringify(previous, null, 2) + "\n");
for (const script of scripts.slice(first)) {
  const env = { ...process.env, INSIDEER_ENVIRONMENT: script === "build" ? "development" : "qualification", NEXT_PUBLIC_APP_ENV: script === "build" ? "development" : "qualification",
    A2D1_AGENT_ROOT: windowsRoot, A2D1_REQUIRE_AGENT_SOURCE: "1", DATABASE_URL: "", DATABASE_RUNTIME_URL: "", DATABASE_SCHEDULER_URL: "", DATABASE_PROVIDER_ADMIN_URL: "", DATABASE_READ_URL: "",
    NEXT_TELEMETRY_DISABLED: "1", NODE_PATH: path.join(root, "node_modules"), PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH };
  delete env.INSIDEER_NETWORK_SENSOR_QUALIFICATION_ENABLED;
  if (script === "build") { delete env.A2D1_AGENT_ROOT; delete env.A2D1_REQUIRE_AGENT_SOURCE; }
  const started = Date.now();
  const result = spawnSync(process.execPath, [npm, "run", script], { cwd: root, env, encoding: "utf8", maxBuffer: 100 * 1024 * 1024 });
  const log = (result.stdout ?? "") + (result.stderr ?? "") + (result.error ? String(result.error) : "");
  const id = script.replaceAll(":", "-");
  if (existsSync(path.join(evidence, id + ".log"))) {
    const prior = readFileSync(path.join(evidence, id + ".log"));
    writeFileSync(path.join(evidence, `${id}-previous-${createHash("sha256").update(prior).digest("hex").slice(0, 12)}.log`), prior);
  }
  writeFileSync(path.join(evidence, id + ".log"), log);
  const record = { gate: script, exitCode: result.status ?? -1, seconds: (Date.now() - started) / 1000, logSha256: createHash("sha256").update(log).digest("hex") };
  if (script === "test:unit") {
    record.passed = Number(log.match(/# pass (\d+)/)?.[1] ?? 0); record.failed = Number(log.match(/# fail (\d+)/)?.[1] ?? -1); record.skipped = Number(log.match(/# skipped (\d+)/)?.[1] ?? -1);
    if (!record.passed || record.failed || record.skipped) record.exitCode = -1;
  }
  records.push(record); console.log(JSON.stringify(record));
  writeFileSync(path.join(evidence, "dashboard-gates.json"), JSON.stringify({ node: process.version, npm: JSON.parse(readFileSync(path.join(path.dirname(npm), "../package.json"))).version,
    complete: records.length === scripts.length, passed: records.every((item) => item.exitCode === 0), evidenceClass: "ENVIRONMENT_INDEPENDENT", records }, null, 2) + "\n");
  if (record.exitCode !== 0) process.exit(1);
}
