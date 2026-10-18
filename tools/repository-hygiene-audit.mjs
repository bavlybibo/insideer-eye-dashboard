import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const check = (label, condition, detail = "") => {
  if (condition) {
    passed++;
    console.log(`PASS  ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
};
const rootEntries = await readdir(root, { withFileTypes: true });
const ignoredRuntimeRootFile = (name) => name === ".env" || name === ".env.local" || name.endsWith(".log");
const rootFiles = rootEntries
  .filter((entry) => entry.isFile() && !ignoredRuntimeRootFile(entry.name))
  .map((entry) => entry.name);
const repositoryGovernanceFiles = new Set([
  '.editorconfig',
  '.gitattributes',
  '.gitignore',
  'CONTRIBUTING.md',
  'SECURITY.md',
]);
const productRootFiles = rootFiles.filter((name) => !repositoryGovernanceFiles.has(name));
const docs = (await readdir(path.join(root, "docs"), { withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name);
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const changelog = await readFile(path.join(root, "CHANGELOG.md"), "utf8");
const readme = await readFile(path.join(root, "README.md"), "utf8");

const staleRootPatterns = [
  /^RELEASE-0\./,
  /^VALIDATION-RESULTS-0\./,
  /-REPORT-0\.\d+/,
  /^VERIFY-(?:P0|P1|P2|DASHBOARD|DETECTION|ENDPOINT|ENTITY|IAM|INCIDENT|PRODUCT)-/,
];
const stale = rootFiles.filter((name) => staleRootPatterns.some((pattern) => pattern.test(name)));
check("root release clutter is removed", stale.length === 0, stale.join(", "));
check("root file surface is bounded", productRootFiles.length <= 50, `found ${productRootFiles.length}`);
const a2d5ProductionDocs = [
  "BACKUP_RESTORE.md",
  "OPERATIONS_RUNBOOK.md",
  "PRODUCTION_DEPLOYMENT.md",
  "RELEASE_PROCESS.md",
  "SECURITY_CONFIGURATION.md",
];
check("documentation surface remains bounded", docs.length <= 45, `found ${docs.length}`);
check("A2D5 production documentation is canonical", a2d5ProductionDocs.every((name) => docs.includes(name)));
check("generic release verifier is retained", rootFiles.includes("VERIFY-INSIDEER-EYE.ps1"));
check("single canonical changelog retains history", rootFiles.includes("CHANGELOG.md") && changelog.includes("0.60.0"));
check(
  "README describes only the current product entry point",
  readme.includes(pkg.version) && !readme.includes("VERIFY-ENDPOINT-REMEDIATION-060.ps1"),
);
check(
  "current release does not restore standalone release reports to source root",
  !rootFiles.some((name) => /^RELEASE-|^VALIDATION-RESULTS-|REPORT-0\./.test(name)),
);
check("release scripts remain generic operational tools", !rootFiles.some((name) => /^APPLY-DASHBOARD-0\./.test(name)));

if (failures.length) {
  console.error(`\nRepository hygiene failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} repository hygiene checks passed.`);
