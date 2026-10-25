import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { networkSourceManifest, isReviewedNetworkSource } from "../tools/lib/network-source-boundary.mjs";

const root = process.cwd();
const failures = [];
const notes = [];
const ignoredDirectories = new Set([
  ".git",
  ".next",
  "_diagnostics",
  "_verification",
  "coverage",
  "node_modules",
  "playwright-report",
  "target",
  "test-results",
]);
const acceptedComponentLineBudgets = new Map([
  ["src/components/operational/endpoint-action-rail.tsx", 675],
  ["src/components/shared/unified-graph-engine.tsx", 837],
  ["src/features/devices/components/device-inventory-workspace.tsx", 439],
  ["src/features/remediation/endpoint-remediation-client.tsx", 619],
  ["src/features/soc/detection-rules-panel.tsx", 644],
  ["src/features/soc/hunt-query-studio.tsx", 512],
  ["src/features/support/support-workspace.tsx", 596],
]);
const acceptedTypeScriptLineBudgets = new Map([
  ["src/repositories/development-insider-risk.repository.ts", 492],
  ["src/services/agent-0191.service.ts", 851],
  ["src/services/agent-control-plane/command.service.ts", 383],
  ["src/services/attended-support-provider.service.ts", 416],
  ["src/services/exposure-remediation/objectives.ts", 456],
  ["src/services/remediation/remediation-execution.service.ts", 455],
  ["src/services/support.service.ts", 517],
]);

async function walk(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await walk(absolute)));
    else output.push(absolute);
  }
  return output;
}

function relative(file) {
  return path.relative(root, file).replaceAll("\\", "/");
}

async function exists(file) {
  try {
    await stat(path.join(root, file));
    return true;
  } catch {
    return false;
  }
}

function resolveLocalModule(importer, specifier, sourceByStem) {
  let stem;
  if (specifier.startsWith("@/")) stem = path.posix.join("src", specifier.slice(2));
  else if (specifier.startsWith(".")) {
    const importerDirectory = path.posix.dirname(relative(importer));
    stem = path.posix.normalize(path.posix.join(importerDirectory, specifier));
  } else return null;

  stem = stem.replace(/\.(?:[cm]?[jt]sx?|json)$/, "");
  return sourceByStem.get(stem) ?? sourceByStem.get(`${stem}/index`) ?? null;
}

const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const appConstants = await readFile(path.join(root, "src/constants/app.ts"), "utf8");
if (!appConstants.includes(`"${packageJson.version}"`))
  failures.push(`src/constants/app.ts does not use package version ${packageJson.version}.`);

for (const section of ["dependencies", "devDependencies"]) {
  for (const [name, version] of Object.entries(packageJson[section] ?? {})) {
    if (version === "latest" || /^[~^*]/.test(version))
      failures.push(`${section}.${name} is not pinned exactly (${version}).`);
  }
}

const removedLocalHookPackages = ["husky", "lint-staged", "@commitlint/cli", "@commitlint/config-conventional"];
for (const name of removedLocalHookPackages) {
  if (packageJson.dependencies?.[name] || packageJson.devDependencies?.[name]) {
    failures.push(`${name} should not be restored; release checks run through explicit npm gates.`);
  }
}

const requiredScripts = [
  "dev",
  "build",
  "start",
  "typecheck",
  "static:validate",
  "codebase:audit",
  "production-foundation:audit",
  "openapi:check",
  "audit:source",
  "powershell:audit",
  "verify:live",
];
for (const script of requiredScripts)
  if (!packageJson.scripts?.[script]) failures.push(`Missing npm script: ${script}`);

const requiredFiles = [
  ".env.example",
  "README.md",
  "docs/README.md",
  "docs/ARCHITECTURE.md",
  "docs/DEPLOYMENT.md",
  "docs/SECURITY_MODEL.md",
  "docs/DESIGN_SYSTEM.md",
  "docs/ACCESSIBILITY.md",
  "openapi/insideer-eye-api.yaml",
  "src/config/api-contracts.ts",
  "src/services/provider-http.ts",
  "START-INSIDEER-EYE.ps1",
  "VERIFY-INSIDEER-EYE.ps1",
  "COLLECT-DIAGNOSTICS.ps1",
  "scripts/powershell-release-audit.mjs",
];
for (const file of requiredFiles) if (!(await exists(file))) failures.push(`Missing required file: ${file}`);

const docsDirectory = path.join(root, "docs");
let docs = [];
if (await exists("docs")) {
  docs = (await readdir(docsDirectory, { withFileTypes: true })).filter((entry) => entry.isFile());
  if (docs.length > 45)
    failures.push(`Documentation set has ${docs.length} files; expected at most 45 current references.`);
} else {
  failures.push("Missing required directory: docs");
}
notes.push(`${docs.length} current documentation files`);

const scripts = (await readdir(path.join(root, "scripts"), { withFileTypes: true })).filter((entry) => entry.isFile());
if (scripts.length > 19)
  failures.push(`scripts/ has ${scripts.length} files; expected at most 19 maintained utilities.`);
notes.push(`${scripts.length} maintained scripts`);

const repositoryFiles = await walk(root);
const networkManifest = networkSourceManifest(root);
const reviewedFixtureLogs = new Set();
for (const file of repositoryFiles) {
  const display = relative(file);
  if (/^modules\/network-sensor\/(?:fixtures\/(?:source|negative)|sensor-source\/crates\/insideer-network-sensor\/fixtures\/source)\/[^/]+\.log$/u.test(display)
    && isReviewedNetworkSource(display, await readFile(file), networkManifest)) reviewedFixtureLogs.add(file);
}
const junkNames = new Set([".DS_Store", "Thumbs.db"]);
const junkSuffixes = [".log", ".tmp", ".bak", ".orig", ".rej"];
const junkFiles = repositoryFiles.filter((file) => {
  const name = path.basename(file);
  const display = relative(file);
  const isPreservedLog =
    name.endsWith(".log") &&
    (display.startsWith("qualification/") || (!display.includes("/") && /^\.next-[\w.-]+\.log$/.test(display)));
  return !isPreservedLog && !reviewedFixtureLogs.has(file) && (junkNames.has(name) || junkSuffixes.some((suffix) => name.endsWith(suffix)));
});
for (const file of junkFiles) failures.push(`Generated or temporary file committed: ${relative(file)}`);

const markdownFiles = repositoryFiles.filter((file) => file.endsWith(".md"));
let brokenMarkdownLinks = 0;
for (const file of markdownFiles) {
  const source = await readFile(file, "utf8");
  for (const match of source.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1].trim();
    if (!target || target.startsWith("#") || /^(?:https?:|mailto:)/.test(target)) continue;
    const localTarget = target.split("#", 1)[0];
    if (!localTarget) continue;
    try {
      await stat(path.resolve(path.dirname(file), decodeURIComponent(localTarget)));
    } catch {
      brokenMarkdownLinks += 1;
      failures.push(`${relative(file)} links to a missing local file: ${target}`);
    }
  }
}

const allFiles = await walk(path.join(root, "src"));
const sourceFiles = allFiles.filter((file) => /\.(?:ts|tsx)$/.test(file));
const sourceByStem = new Map(sourceFiles.map((file) => [relative(file).replace(/\.(?:ts|tsx)$/, ""), file]));
// The single immutable, pure type contract is the only external source module
// imported by Dashboard types. Proposed handlers and SQL remain unregistered.
const networkContract = "modules/network-sensor/backend-integration/src/contracts.ts";
if (networkManifest.has(networkContract)) {
  const absolute = path.join(root, networkContract);
  if (!isReviewedNetworkSource(networkContract, await readFile(absolute), networkManifest)) failures.push("Network type contract differs from reviewed bytes");
  else sourceByStem.set(networkContract.replace(/\.ts$/u, ""), absolute);
}
const referenced = new Set();
const importPattern = /(?:\bfrom\s*|\bimport\s*\(|\bimport\s*)["']([^"']+)["']/g;
let arbitraryCompactText = 0;
let hiddenDoubleClick = 0;
let oversizedComponents = 0;
let oversizedSupportFiles = 0;
let extremeLineCount = 0;
let oversizedCssFiles = 0;

for (const file of sourceFiles) {
  const source = await readFile(file, "utf8");
  const display = relative(file);
  const lines = source.split(/\r?\n/);
  const maxLine = Math.max(0, ...lines.map((line) => line.length));
  const componentLineBudget = acceptedComponentLineBudgets.get(display) ?? 365;
  const typeScriptLineBudget = acceptedTypeScriptLineBudgets.get(display) ?? 380;
  arbitraryCompactText += source.match(/text-\[13px\]/g)?.length ?? 0;
  if (source.includes("onDoubleClick") && !display.endsWith("unified-graph-engine.tsx"))
    hiddenDoubleClick += source.match(/onDoubleClick/g)?.length ?? 0;
  if (display.endsWith(".tsx") && lines.length > componentLineBudget) {
    oversizedComponents += 1;
    failures.push(`${display} has ${lines.length} lines; its component budget is ${componentLineBudget} lines.`);
  }
  if (display.endsWith(".ts") && lines.length > typeScriptLineBudget) {
    oversizedSupportFiles += 1;
    failures.push(
      `${display} has ${lines.length} lines; its TypeScript module budget is ${typeScriptLineBudget} lines.`,
    );
  }
  if (maxLine > 900) {
    extremeLineCount += 1;
    failures.push(`${display} contains a ${maxLine}-character line; format or extract the JSX.`);
  }
  for (const match of source.matchAll(importPattern)) {
    const resolved = resolveLocalModule(file, match[1], sourceByStem);
    if (resolved) referenced.add(resolved);
    else if ((match[1].startsWith("@/") || match[1].startsWith(".")) && !/\.(?:css|json|svg|png|jpe?g|webp)$/.test(match[1]))
      failures.push(`${display} imports an unresolved local module: ${match[1]}`);
  }
}

const conventionEntries = new Set(
  sourceFiles.filter((file) => {
    const display = relative(file);
    return (
      display.startsWith("src/app/") ||
      display === "src/middleware.ts" ||
      display === "src/proxy.ts" ||
      display === "src/instrumentation.ts" ||
      display.endsWith(".d.ts")
    );
  }),
);

for (const directory of ["tests", "tools", "scripts"]) {
  if (!(await exists(directory))) continue;
  const verificationFiles = (await walk(path.join(root, directory))).filter((file) => /\.(?:[cm]?js|tsx?)$/.test(file));
  for (const file of verificationFiles) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/["'`](src\/[A-Za-z0-9_./-]+\.(?:ts|tsx))["'`]/g)) {
      const referencedSource = sourceByStem.get(match[1].replace(/\.(?:ts|tsx)$/, ""));
      if (referencedSource) referenced.add(referencedSource);
    }
  }
}

const cssFiles = (await walk(path.join(root, "src"))).filter((file) => file.endsWith(".css"));
for (const file of cssFiles) {
  const source = await readFile(file, "utf8");
  const display = relative(file);
  const lines = source.split(/\r?\n/);
  const bytes = Buffer.byteLength(source);
  const isUnifiedDesignSystem = display === "src/styles/design-system.css";
  if (isUnifiedDesignSystem) {
    if (bytes > 554_583 || lines.length > 25_074) {
      oversizedCssFiles += 1;
      failures.push(
        `${display} is ${bytes} bytes / ${lines.length} lines; the intentional R13.2 unified design-system source exceeded its bounded consolidation budget.`,
      );
    }
  } else if (bytes > 15_000 || lines.length > 700) {
    oversizedCssFiles += 1;
    failures.push(`${display} is ${bytes} bytes / ${lines.length} lines; split CSS ownership boundaries.`);
  }
  for (const match of source.matchAll(/@import\s+["']([^"']+)["']/g)) {
    if (!match[1].startsWith(".")) continue;
    const imported = path.resolve(path.dirname(file), match[1]);
    try {
      await stat(imported);
    } catch {
      failures.push(`${display} imports missing CSS: ${match[1]}`);
    }
  }
}

const unreferenced = sourceFiles.filter((file) => !referenced.has(file) && !conventionEntries.has(file));
for (const file of unreferenced) failures.push(`Unreferenced source module: ${relative(file)}`);
if (arbitraryCompactText > 0) failures.push(`Found ${arbitraryCompactText} arbitrary text-[13px] utilities.`);
if (hiddenDoubleClick > 0) failures.push(`Found ${hiddenDoubleClick} hidden non-graph double-click interactions.`);

notes.push(`${sourceFiles.length} source modules`);
notes.push("runtime package excludes test modules");
notes.push(`${cssFiles.length} CSS modules`);
notes.push(`${unreferenced.length} unreferenced modules`);
notes.push(`${oversizedComponents} components above 365 lines`);
notes.push(`${oversizedSupportFiles} TypeScript modules above 380 lines`);
notes.push(
  `${acceptedComponentLineBudgets.size + acceptedTypeScriptLineBudgets.size} accepted dense modules with fixed no-growth budgets`,
);
notes.push(`${extremeLineCount} source files with lines above 900 characters`);
notes.push(`${oversizedCssFiles} oversized CSS modules`);
notes.push(`${junkFiles.length} generated or temporary files`);
notes.push(`${brokenMarkdownLinks} broken local documentation links`);

if (failures.length > 0) {
  console.error(`Codebase audit failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Codebase audit passed.");
for (const note of notes) console.log(`- ${note}`);
