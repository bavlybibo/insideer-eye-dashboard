import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import assert from "node:assert/strict";

const [approvedRoot, evidenceRoot] = process.argv.slice(2);
if (!approvedRoot || !evidenceRoot) throw new Error("Approved A2D6.1 root and external evidence root required");
const root = process.cwd();
const target = path.join(root, "modules/network-sensor");
assert.ok(!existsSync(target), "Never overwrite a prior import");
const manifestBytes = readFileSync(path.join(approvedRoot, "manifests/network-integration-source.sha256"));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
assert.equal(sha(manifestBytes), "baf81ecef2ff446b66682ac1413a1484ba3c6dbf80963df768b590a00ebe053b");
const rows = manifestBytes.toString("utf8").trim().split("\n").map((line) => {
  const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
  assert.ok(match, "Invalid manifest row");
  const [, hash, file] = match;
  assert.ok(!path.isAbsolute(file) && !file.split("/").includes(".."));
  assert.doesNotMatch(file, /(?:^|\/)(?:node_modules|target|dist|vendor|cache|\.cache|__pycache__|logs|tmp|temp)(?:\/|$)/);
  assert.equal(sha(readFileSync(path.join(approvedRoot, "network", file))), hash, `Source mismatch: ${file}`);
  return { file, hash };
});
assert.equal(rows.length, 166);
assert.equal(new Set(rows.map((row) => row.file)).size, 166);
// Verify all sources before creating anything. Approved .log entries are 14
// deterministic Zeek fixtures, never operational logs or qualification output.
for (const { file, hash } of rows) {
  const output = path.join(target, file);
  mkdirSync(path.dirname(output), { recursive: true });
  copyFileSync(path.join(approvedRoot, "network", file), output);
  assert.equal(sha(readFileSync(output)), hash);
}
const recomputed = rows.map(({ file }) => `${sha(readFileSync(path.join(target, file)))}  ${file}\n`).join("");
assert.equal(sha(recomputed), sha(manifestBytes));
const qualification = path.join(root, "qualification/a2d6-n1");
mkdirSync(qualification, { recursive: true });
writeFileSync(path.join(qualification, "NETWORK_CLEAN_SOURCE.sha256"), recomputed);
mkdirSync(evidenceRoot, { recursive: true });
const result = { phase: 0, sensorVersion: "0.1.0", files: rows.length, manifestSha256: sha(recomputed), exact: true,
  executedOrRegistered: false, benchmarkAuthority: "NONE", deterministicLogFixtures: rows.filter(({ file }) => file.endsWith(".log")).length };
writeFileSync(path.join(evidenceRoot, "NETWORK_IMPORT.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
