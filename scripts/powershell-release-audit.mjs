import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const failures = [];
const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const version = packageJson.version;

const requiredRootScripts = [
  "START-INSIDEER-EYE.ps1",
  "SETUP-LIVE.ps1",
  "START-LIVE.ps1",
  "VERIFY-INSIDEER-EYE.ps1",
  "CHECK-LIVE.ps1",
  "COLLECT-DIAGNOSTICS.ps1",
  "STOP-LIVE.ps1",
  "RESET-LIVE.ps1",
];
for (const file of requiredRootScripts) {
  try {
    await stat(path.join(root, file));
  } catch {
    failures.push(`Missing PowerShell release script: ${file}`);
  }
}

const rootPowerShellFiles = (await readdir(root, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith(".ps1"))
  .map((entry) => entry.name);
for (const file of rootPowerShellFiles) {
  const source = await readFile(path.join(root, file), "utf8");
  if (!source.includes("$ErrorActionPreference = 'Stop'")) failures.push(`${file} does not stop on PowerShell errors.`);
  if (!source.includes("Set-StrictMode -Version Latest")) failures.push(`${file} does not enable strict mode.`);
  if (file !== "RESET-LIVE.ps1" && /docker compose down\s+-v|docker compose down[^\r\n]*--volumes/iu.test(source)) {
    failures.push(`${file} can delete the PostgreSQL volume; only RESET-LIVE.ps1 may do that.`);
  }
}

const setup = await readFile(path.join(root, "SETUP-LIVE.ps1"), "utf8");
for (const token of [
  "Invoke-VerifiedImageBuild",
  "deployment\\.setup-complete",
  "_diagnostics",
  "docker compose up -d --no-build",
  "Credentials and PostgreSQL data were preserved",
  "Assert-DashboardApiHealth",
  "Assert-VerifiedRuntimeImage",
]) {
  if (!setup.includes(token)) failures.push(`SETUP-LIVE.ps1 is missing release safeguard: ${token}`);
}
const catchBlock = setup.slice(setup.lastIndexOf("} catch {"));
if (/Remove-Item\s+\$RootEnvironment|Remove-Item\s+\$AppEnvironment/u.test(catchBlock)) {
  failures.push("SETUP-LIVE.ps1 deletes credentials after a failed build.");
}

const dockerIgnore = await readFile(path.join(root, ".dockerignore"), "utf8");
const dockerfile = await readFile(path.join(root, "Dockerfile"), "utf8");
if (/^(?:\.github|docs|tests)\s*$/mu.test(dockerIgnore)) {
  failures.push(
    ".dockerignore must retain CI metadata, docs, and tests for the builder's in-image quality and unit gates.",
  );
}
const runtimeStage = dockerfile.split("FROM base AS runtime")[1] ?? "";
if (/^COPY[^\n]*(?:\.github|docs|tests)/mu.test(runtimeStage)) {
  failures.push("The production runtime stage must not copy builder-only CI metadata, docs, or tests.");
}

for (const token of [
  "npm run lockfile:check",
  "npm run typecheck",
  "npm run test:unit",
  "npm run verify:quality",
  "npm run build",
  "check-production-config.mjs --production",
  `org.opencontainers.image.version=\"${version}\"`,
]) {
  if (!dockerfile.includes(token)) failures.push(`Dockerfile is missing release gate: ${token}`);
}
if (/npm install/u.test(dockerfile)) {
  failures.push("Dockerfile must not fall back to npm install after R10.");
}

const searchableFiles = [
  ...rootPowerShellFiles.map((file) => path.join(root, file)),
  path.join(root, "Dockerfile"),
  path.join(root, "scripts", "finalize-release.ps1"),
  path.join(root, "scripts", "setup.ps1"),
  path.join(root, "scripts", "setup.sh"),
];
for (const file of searchableFiles) {
  const source = await readFile(file, "utf8");
  for (const match of source.matchAll(/npm run ([A-Za-z0-9:_-]+)/gu)) {
    if (!packageJson.scripts?.[match[1]])
      failures.push(`${path.relative(root, file)} references missing npm script: ${match[1]}`);
  }
  if (/0\.39\.[1-9]|0\.13\.2-release/gu.test(source))
    failures.push(`${path.relative(root, file)} contains a stale release identifier.`);
}

if (failures.length) {
  console.error(`PowerShell/release audit failed (${failures.length}):`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log(`PowerShell/release audit passed for ${rootPowerShellFiles.length} root scripts and release ${version}.`);
