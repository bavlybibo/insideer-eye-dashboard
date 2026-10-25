import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const [group, evidencePath, windowsRoot, linuxRoot] = process.argv.slice(2);
if (!["dashboard", "windows"].includes(group) || !evidencePath || !windowsRoot || !linuxRoot) {
  throw new Error("Usage: node a2d6-l1-gates.mjs dashboard|windows EXTERNAL_EVIDENCE WINDOWS_ROOT LINUX_ROOT");
}
if (process.versions.node !== "22.16.0") throw new Error("Pinned Node 22.16.0 required");
const root = process.cwd();
if (group === "dashboard" && [".env", ".env.local", ".env.production", ".env.production.local", ".env.test", ".env.test.local"].some((name) => existsSync(path.join(root, name)))) {
  throw new Error("Active environment files require review before DB-free qualification");
}
const evidence = path.resolve(evidencePath);
if (evidence.startsWith(root + path.sep)) throw new Error("Keep execution logs outside source");
mkdirSync(evidence, { recursive: true });
const npm = path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js");
const npmGate = (id, script = id) => ({ id, command: process.execPath, args: [npm, "run", script], cwd: root });
const gates = group === "dashboard" ? [
  npmGate("runtime-check", "runtime:check"), npmGate("unit", "test:unit"), npmGate("typecheck"), npmGate("lint"), npmGate("quality", "verify:quality"),
  npmGate("convergence", "a2d1:convergence:audit"), npmGate("file-policy", "a2d4:p1:file-policy:audit"),
  npmGate("support", "a2d5:p1.25:support:audit"), npmGate("a2d5-p0", "a2d5:p0:production-readiness:audit"),
  npmGate("a2d5-p1", "a2d5:p1:release-assurance:audit"),
  { id: "producer-contract", command: process.execPath, args: ["tools/qualification/a2d6-l1-contract.mjs", path.join(path.dirname(evidence), "linux-producer-fixtures.json")], cwd: root },
  npmGate("build"),
] : [
  { id: "fmt", command: "cargo", args: ["+1.97.1", "fmt", "--all", "--", "--check"], cwd: windowsRoot },
  { id: "check", command: "cargo", args: ["+1.97.1", "check", "--locked", "--all-targets", "--all-features"], cwd: windowsRoot },
  { id: "clippy", command: "cargo", args: ["+1.97.1", "clippy", "--locked", "--all-targets", "--all-features", "--", "-D", "warnings"], cwd: windowsRoot },
  ...["validate-agent-project", "p0-contract-authority-audit", "p2-1-connected-experience-audit", "a2d4-p0-provider-audit", "run-regression"].map((name) => ({
    id: name, command: process.execPath, args: [`tools/${name}.mjs`], cwd: windowsRoot,
  })),
  { id: "rustsec-windows", command: "cargo", args: ["+1.97.1", "audit", "--json"], cwd: windowsRoot },
  { id: "rustsec-linux", command: "cargo", args: ["+1.97.1", "audit", "--file", path.join(linuxRoot, "Cargo.lock"), "--json"], cwd: windowsRoot },
];
const records = [];
for (const gate of gates) {
  const start = Date.now();
  const build = gate.id === "build";
  const env = { ...process.env, PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH,
    INSIDEER_ENVIRONMENT: build ? "development" : "qualification", NEXT_PUBLIC_APP_ENV: build ? "development" : "qualification",
    A2D1_AGENT_ROOT: windowsRoot, A2D1_REQUIRE_AGENT_SOURCE: "1", NODE_PATH: path.join(root, "node_modules"),
    DATABASE_URL: "", DATABASE_RUNTIME_URL: "", DATABASE_SCHEDULER_URL: "", DATABASE_PROVIDER_ADMIN_URL: "", DATABASE_READ_URL: "",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  delete env.DATABASE_READ_REPLICA_URL;
  if (build) { delete env.A2D1_AGENT_ROOT; delete env.A2D1_REQUIRE_AGENT_SOURCE; }
  const result = spawnSync(gate.command, gate.args, { cwd: gate.cwd, env, encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
  const output = (result.stdout ?? "") + (result.stderr ?? "") + (result.error ? String(result.error) : "");
  writeFileSync(path.join(evidence, gate.id + ".log"), output);
  const record = { id: gate.id, exitCode: result.status ?? -1, durationSeconds: (Date.now() - start) / 1000,
    logSha256: createHash("sha256").update(output).digest("hex"), evidenceClass: "ENVIRONMENT_INDEPENDENT" };
  if (gate.id === "unit") {
    record.passed = Number(output.match(/# pass (\d+)/)?.[1] ?? 0);
    record.failed = Number(output.match(/# fail (\d+)/)?.[1] ?? -1);
    record.skipped = Number(output.match(/# skipped (\d+)/)?.[1] ?? -1);
    if (!record.passed || record.failed || record.skipped) record.exitCode = -1;
  }
  if (gate.id.startsWith("rustsec") && result.status === 0) {
    const audit = JSON.parse(result.stdout);
    writeFileSync(path.join(evidence, gate.id + ".json"), JSON.stringify(audit, null, 2) + "\n");
    record.vulnerabilities = audit.vulnerabilities.count;
    record.warnings = Object.values(audit.warnings ?? {}).reduce((count, values) => count + values.length, 0);
  }
  records.push(record);
  writeFileSync(path.join(evidence, "gates.json"), JSON.stringify({ group, node: process.version, npm: JSON.parse(readFileSync(path.join(path.dirname(npm), "../package.json"))).version,
    complete: records.length === gates.length, records, passed: records.every((item) => item.exitCode === 0) }, null, 2) + "\n");
  console.log(JSON.stringify(record));
  if (record.exitCode !== 0) process.exit(1);
}
