import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourceOnly = process.argv.includes("--source-only");
const failures = [];
const passes = [];
const check = (name, condition, detail = "") => {
  if (condition) passes.push(name);
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read("package.json"));

check("R10 release identity", ["0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("Node runtime is exact", pkg.engines?.node === "22.16.0" && read(".node-version").trim() === "22.16.0" && read(".nvmrc").trim() === "22.16.0");
check("npm runtime is exact", pkg.engines?.npm === "10.9.2" && pkg.packageManager === "npm@10.9.2");
check("Biome is pinned exactly", pkg.devDependencies?.["@biomejs/biome"] === "2.5.10");
check("Biome configuration exists", exists("biome.json") && read("biome.json").includes("schemas/2.5.10"));
for (const script of ["lint", "lint:ci", "format", "format:check", "lockfile:bootstrap", "lockfile:check", "r10:source:audit", "r10:repro:audit", "ci:source", "ci:integration"]) {
  check(`R10 script exists: ${script}`, Boolean(pkg.scripts?.[script]));
}
const npmrc = read(".npmrc");
for (const rule of ["save-exact=true", "package-lock=true", "engine-strict=true", "fund=false"]) check(`npm policy: ${rule}`, npmrc.includes(rule));
const docker = read("Dockerfile");
check("Docker Node image is exact and digest-pinned", docker.includes("node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e"));
check("Docker dependency stages use npm ci only", docker.includes("npm ci --no-audit --no-fund") && !/npm install/.test(docker));
check("Docker image verifies Node and npm versions", docker.includes('node --version') && docker.includes('npm --version') && docker.includes('v22.16.0') && docker.includes('10.9.2'));
const runtimeSection = docker.split("FROM base AS runtime")[1] ?? "";
check("Runtime image no longer auto-migrates on startup", !runtimeSection.includes("migrate-database.mjs"));
check("Dedicated migration image target exists", docker.includes(" AS migrator") && docker.includes("scripts/migrate-database.mjs") && docker.includes("check-production-config.mjs --migration"));

check("CI workflow exists", exists(".github/workflows/quality.yml"));
if (exists(".github/workflows/quality.yml")) {
  const ci = read(".github/workflows/quality.yml");
  check("CI uses immutable checkout action SHA", ci.includes("actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803"));
  check("CI uses immutable setup-node action SHA", ci.includes("actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38"));
  check("CI runs npm ci", ci.includes("npm ci --no-audit --no-fund"));
  check("CI runs Biome lint", ci.includes("npm run lint:ci"));
  check("CI runs typecheck and unit tests", ci.includes("npm run typecheck") && ci.includes("npm run test:unit"));
  check("CI runs cumulative quality gate", ci.includes("npm run verify:quality"));
  check("CI builds production Next bundle", ci.includes("npm run build"));
  check("CI provisions PostgreSQL integration job", ci.includes("postgres:16-alpine") && ci.includes("TEST_DATABASE_RUNTIME_URL"));
  check("CI runs PostgreSQL integration tests", ci.includes("npm run test:integration"));
  check("CI runs public Playwright E2E", ci.includes("npx playwright install --with-deps chromium") && ci.includes("npm run test:e2e"));
  check("CI token permissions are read-only", ci.includes("contents: read") && !ci.includes("contents: write"));
}

const setupSh = read("scripts/setup.sh");
check("Unix setup refuses missing lockfile", setupSh.includes("package-lock.json is required") && setupSh.includes("npm ci"));
const setupPs = read("scripts/setup.ps1");
check("PowerShell setup refuses missing lockfile", setupPs.includes("package-lock.json is required") && setupPs.includes("npm ci"));
check("Lockfile validator exists", exists("tools/release/check-lockfile.mjs"));
check("Lockfile bootstrap is explicit one-time operation", exists("tools/release/bootstrap-lockfile.mjs") && read("tools/release/bootstrap-lockfile.mjs").includes("Refusing to generate a lockfile in CI"));
check("Reproducible-build operations documented", exists("docs/REPRODUCIBLE-BUILDS.md"));

if (!sourceOnly) {
  check("Committed package-lock.json exists", exists("package-lock.json"), "registry-connected bootstrap is still required");
  if (exists("package-lock.json")) {
    try {
      const lock = JSON.parse(read("package-lock.json"));
      check("Committed lockfile uses npm lockfile v3", lock.lockfileVersion === 3);
      check("Committed lockfile release matches package", lock.version === pkg.version && lock.packages?.[""]?.version === pkg.version);
      check("Committed lockfile contains Biome", Boolean(lock.packages?.["node_modules/@biomejs/biome"]));
    } catch (error) {
      check("Committed lockfile parses", false, error.message);
    }
  }
}

if (failures.length) {
  console.error(`R10 reproducible builds audit failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`R10 reproducible builds ${sourceOnly ? "source " : ""}audit passed (${passes.length}/${passes.length}).`);
