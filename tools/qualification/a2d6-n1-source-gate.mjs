import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { networkSourceManifest } from "../lib/network-source-boundary.mjs";

const [evidence, mode] = process.argv.slice(2), root = process.cwd();
assert.ok(path.isAbsolute(evidence) && !path.resolve(evidence).startsWith(root + path.sep));
function git(args) {
  const result = spawnSync("git", args, { maxBuffer: 64 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr?.toString()); return result.stdout;
}
const files = git(["diff", "--cached", "--name-only", "-z"]).toString().split("\0").filter(Boolean);
assert.ok(files.length > 169, "Stage the complete reviewed N1 delta first");
const network = networkSourceManifest(root);
const includedNetwork = git(["ls-files", "-z", "modules/network-sensor"]).toString().split("\0").filter(Boolean);
assert.equal(includedNetwork.length, 169); assert.equal(network.size, 169);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
for (const file of includedNetwork) assert.equal(hash(git(["show", `:${file}`])), network.get(file), `Network index byte mismatch: ${file}`);
const protectedPaths = ["contracts/agent", "src/config/rbac.ts", "src/types/enterprise-security.ts", "src/lib/detection-evidence-v1.ts", "src/lib/detection-evidence-v1-contract.ts", "src/types/detection-evidence.ts", "src/services/operational-network.service.ts", "src/services/operational-network", "src/app/(platform)/network", "qualification/a2d5", "qualification/a2d55", "qualification/a2d6-l1"];
assert.equal(git(["diff", "HEAD", "--name-only", "--", ...protectedPaths]).length, 0, "Protected baseline changed");
const deniedPath = /(?:^|\/)(?:node_modules|target|dist|\.next|cache|\.auth)(?:\/|$)|(?:^|\/)\.env(?:$|\.local$)|\.(?:dump|db|sqlite3?|exe|msi|pem|pfx|key|tsbuildinfo)$/iu;
const forbidden = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/u,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/u, /\bgithub_pat_[A-Za-z0-9_]{30,}\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u, /(?:postgres(?:ql)?:\/\/)[^\s:'"]+:[^\s@'"<>]+@/u,
  /C:[\\/]+Users[\\/]+PC[\\/]/iu,
];
const manifest = [];
let documentedTestPlaceholders = 0;
for (const file of files) {
  assert.ok(!deniedPath.test(file), `Forbidden source inclusion: ${file}`);
  if (file.endsWith(".log")) assert.ok(network.has(file), `Unreviewed log: ${file}`);
  const bytes = git(["show", `:${file}`]); let source = bytes.toString("utf8");
  if (["modules/network-sensor/README.md", "modules/network-sensor/RUN_AND_TEST.md"].includes(file)) {
    // Exact immutable handoff examples, not an actual runtime account/URL.
    assert.equal(hash(bytes), network.get(file));
    const placeholder = /postgres:\/\/test:test@127\.0\.0\.1:5432\/insideer_network/gu;
    documentedTestPlaceholders += [...source.matchAll(placeholder)].length;
    source = source.replace(placeholder, "documented-loopback-test-placeholder");
  }
  for (const pattern of forbidden) assert.ok(!pattern.test(source), `Secret/private-path pattern in ${file}; value redacted`);
  manifest.push(`${hash(bytes)}  ${file}\n`);
}
function classify(file) {
  if (file.startsWith("modules/network-sensor/")) {
    const original = new Map(readFileSync("qualification/a2d6-n1/NETWORK_CLEAN_SOURCE.sha256", "utf8").trim().split("\n").map((line) => [`modules/network-sensor/${line.slice(66)}`, line.slice(0,64)]));
    if (!original.has(file)) return ["NETWORK_FOUNDATION", "Versioned durable delivery/profile and exact receipt controls", "No endpoint or live authority", "Rust strict/all-target + exact producer binding"];
    if (original.get(file) !== network.get(file)) return ["BOUNDED_NETWORK_REPAIR", file.includes("tests/") ? "Retained schema test formatting only" : "Spool, scoped passive/correlation truth or unregistered legacy transport repair", "Independent Network only", "Rust strict/all-target"];
    return ["APPROVED_IMPORT", "Frozen 166-file source; fixtures/reference proposals remain unregistered", "No new runtime authority", "Clean manifest + retained controls"];
  }
  if (file.startsWith("qualification/") || file.startsWith("docs/specs/")) return ["QUALIFICATION_DOCUMENT", "Decision, finding, source identity or scope record", "No runtime change", "Source inclusion + manual evidence review"];
  if (file.startsWith("src/types/") || file.startsWith("contracts/")) return ["TYPES_IAM", "Independent Network types; exactly two scoped SERVICE writes", "Roles and Agent contracts unchanged", "IAM parity + typecheck"];
  if (file.startsWith("src/schemas/")) return ["STRICT_SCHEMA", "Compile immutable approved schemas; bounded V2 transport binding", "No V1 contract rewrite", "Seven-record negatives + typecheck"];
  if (file.startsWith("src/")) return ["NETWORK_BACKEND", "Disabled independent scoped producer, persistence or internal read seam", "No UI/Agent/alert authority", "Focused N1 + Dashboard regression"];
  if (file.startsWith("database/")) return ["SOURCE_ONLY_DATABASE", "Staged 048; scoped persistence/RLS/grants; deployed head stays 047", "No migration executed", "SQL static + staging controls; live blocked"];
  if (file.startsWith("tests/")) return ["DETERMINISTIC_TEST", "Actual-source synthetic controls; storage/auth external boundaries replaced", "No DB/network live proof", "Dashboard unit suite"];
  if (file.startsWith("tools/") || file.startsWith("scripts/")) return ["AUDIT_TOOL", "Exact source/permission/route ownership and qualification gates", "Prior baselines remain hash-enforced", "Lint + quality + source review"];
  if (file.startsWith("openapi/")) return ["API_DOCUMENTATION", "Actual qualification-only Network requests, receipts and errors", "No live/deployment claim", "OpenAPI coverage"];
  return ["BUILD_CONFIGURATION", "Scoped byte preservation, type boundary or qualification-only switch", "Production Network disabled", "Configuration + build gates"];
}
if (mode === "--classify") {
  const rows = files.map((file) => `| ${file} | ${classify(file).join(" | ")} |`).join("\n");
  writeFileSync("qualification/a2d6-n1/CHANGED_FILES.md", `# N1 changed-file classification\n\nEvery staged path is classified below. Source import and derivative hashes are in the two Network manifests. Runtime logs, dependency copies and synthetic transport outputs remain external. Database/live qualification is blocked.\n\n| File | Classification | Purpose | Authority impact | Verification |\n| --- | --- | --- | --- | --- |\n${rows}\n`);
}
mkdirSync(evidence, { recursive: true });
writeFileSync(path.join(evidence, "STAGED_SOURCE.sha256"), manifest.join(""));
const result = { state: "PASS_PATTERN_AND_INCLUSION_REVIEW", stagedFiles: files.length, networkFiles: includedNetwork.length, secretPatterns: 0, privateKeyPatterns: 0, privateMachinePaths: 0, runtimeArtifacts: 0,
  documentedTestPlaceholders, protectedSourceChanged: false, indexedManifestSha256: hash(manifest.join("")), limitations: "Pattern scan and manual inclusion review; not a proof that arbitrary secrets cannot exist" };
writeFileSync(path.join(evidence, "SOURCE_GATE.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
