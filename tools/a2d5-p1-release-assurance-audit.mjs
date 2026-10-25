import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");
const requiredDocuments = [
  "A2D5_RELEASE_ROLLBACK.md",
  "A2D5_DISASTER_RECOVERY.md",
  "A2D5_CAPACITY.md",
  "A2D5_SUPPLY_CHAIN.md",
  "A2D5_MIXED_VERSION.md",
  "A2D5_FAILURE_INJECTION.md",
  "A2D5_P1_IMPLEMENTATION.md",
  "A2D5_P1_2_CLOSURE.md",
  "A2D5_PRODUCTION_CANDIDATE.md",
];

for (const document of requiredDocuments) {
  assert.ok(fs.existsSync(path.join(root, "qualification", "a2d5", document)), `${document} is required`);
}

const lockfile = JSON.parse(read("package-lock.json"));
assert.equal(lockfile.packages["node_modules/@biomejs/cli-linux-x64-musl"]?.version, "2.5.10");
assert.equal(lockfile.packages["node_modules/@biomejs/cli-win32-x64"]?.version, "2.5.10");

const workflow = read(".github/workflows/release-provenance.yml");
assert.match(workflow, /AGENT_LATEST_VERSION: 0\.20\.0-beta\.5/u);
assert.match(workflow, /npm sbom --package-lock-only --sbom-format spdx/u);
assert.match(workflow, /candidate-identity\.json/u);
assert.doesNotMatch(workflow, /0\.20\.0-beta\.3/u);

const supplyChain = read("qualification/a2d5/A2D5_SUPPLY_CHAIN.md");
assert.match(supplyChain, /BLOCKED_EXTERNAL_AUTHORITY/u);
assert.match(supplyChain, /snapshot-a2d5-p0-2026-10-18/u);
assert.match(supplyChain, /f5ded3743f7fc077df9254288d4dbf845cdb2467/u);

const candidate = read("qualification/a2d5/A2D5_PRODUCTION_CANDIDATE.md");
assert.match(candidate, /PRODUCTION_DEPLOYMENT_AUTHORIZED:\s*NO/u);
assert.match(candidate, /SIGNED_PRODUCTION_DISTRIBUTION_READY:\s*NO/u);

const mixed = read("qualification/a2d5/A2D5_MIXED_VERSION.md");
assert.match(mixed, /0\.20\.0-beta\.5/u);
assert.match(mixed, /0\.20\.0-beta\.3/u);

const rollback = read("qualification/a2d5/A2D5_RELEASE_ROLLBACK.md");
assert.match(rollback, /IMAGE_ONLY_ROLLBACK_COMPATIBLE/u);
assert.match(rollback, /no new database migration/iu);

console.log("A2D5 P1 release-assurance source audit passed.");
