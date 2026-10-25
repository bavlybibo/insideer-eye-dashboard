import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const passes = [];
const check = (name, condition, detail = "") => {
  if (condition) passes.push(name);
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read("package.json"));

check("R9 release identity", ["0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("Playwright test runner is exactly pinned", pkg.devDependencies?.["@playwright/test"] === "1.62.1");
for (const script of ["test", "test:unit", "test:integration:preflight", "test:integration", "test:e2e:preflight", "test:e2e", "r9:testing:audit"]) {
  check(`test script exists: ${script}`, Boolean(pkg.scripts?.[script]));
}
check("unit runner imports production TypeScript through Node type stripping", pkg.scripts["test:unit"].includes("--experimental-strip-types") && pkg.scripts["test:unit"].includes("tests/unit"));
check("integration runner has explicit safety preflight", pkg.scripts["test:integration"].startsWith("npm run test:integration:preflight") && !pkg.scripts["test:integration"].includes("DATABASE_URL="));
check("E2E runner has explicit safety preflight", pkg.scripts["test:e2e"].startsWith("npm run test:e2e:preflight"));
check("quality gate retains R9 structural testing audit", pkg.scripts["verify:quality"].includes("r9:testing:audit"));

const unitFiles = fs.readdirSync(path.join(root, "tests/unit")).filter((name) => name.endsWith(".test.mjs"));
const integrationFiles = fs.readdirSync(path.join(root, "tests/integration")).filter((name) => name.endsWith(".test.mjs"));
const e2eFiles = fs.readdirSync(path.join(root, "tests/e2e")).filter((name) => name.endsWith(".spec.mjs"));
check("unit layer has at least four executable suites", unitFiles.length >= 4, `found ${unitFiles.length}`);
check("integration layer has at least two executable suites", integrationFiles.length >= 2, `found ${integrationFiles.length}`);
check("E2E layer has at least three browser specs", e2eFiles.length >= 3, `found ${e2eFiles.length}`);

const unitText = unitFiles.map((name) => read(`tests/unit/${name}`)).join("\n");
for (const module of [
  "src/services/support-ticket-lifecycle.ts",
  "src/services/remote-support-state-machine.ts",
  "src/services/agent-support-contract.service.ts",
  "src/lib/auth/oidc-assurance-core.ts",
]) check(`unit tests execute production module: ${module}`, unitText.includes(module));

const integrationPreflight = read("tests/integration/preflight.mjs");
check("integration preflight rejects non-test database names before test execution", integrationPreflight.includes("must contain 'test'") && integrationPreflight.includes("process.exit(1)"));
const dbHelper = read("tests/integration/helpers/database.mjs");
check("integration DB uses dedicated TEST_DATABASE_RUNTIME_URL only", dbHelper.includes("TEST_DATABASE_RUNTIME_URL") && !dbHelper.includes("process.env.DATABASE_URL"));
check("integration DB refuses non-test database names", dbHelper.includes("must contain 'test'") && dbHelper.includes("includes(\"test\")"));
const rlsTest = read("tests/integration/rls-tenant-isolation.test.mjs");
check("integration suite verifies NOBYPASSRLS runtime posture", rlsTest.includes("rolbypassrls") && rlsTest.includes("rolsuper"));
check("integration suite exercises two independent tenant scopes", rlsTest.includes("scopeA") && rlsTest.includes("scopeB") && rlsTest.includes("registration_requests"));
const invariantTest = read("tests/integration/schema-security-invariants.test.mjs");
check("integration suite verifies FORCE RLS and remote-session invariant", invariantTest.includes("relforcerowsecurity") && invariantTest.includes("remote_support_one_nonterminal_session_per_ticket_idx"));
check("integration suite verifies exact-state OIDC bootstrap", invariantTest.includes("insideer_oidc_state_lookup_policy") && invariantTest.includes("oidc_state_hash"));

const e2ePreflight = read("tests/e2e/preflight.mjs");
check("E2E refuses non-local targets by default", e2ePreflight.includes("E2E_ALLOW_NONLOCAL") && e2ePreflight.includes("Refusing E2E against non-local"));
const e2eText = e2eFiles.map((name) => read(`tests/e2e/${name}`)).join("\n");
check("E2E covers unauthenticated fail-closed Support/admin APIs", e2eText.includes("/api/support?limit=1") && e2eText.includes("/api/admin/access-requests"));
check("E2E covers login returnTo open-redirect defense", e2eText.includes("evil.example") && e2eText.includes("returnTo"));
check("E2E covers authenticated Support and realtime truth", e2eText.includes("E2E_BREAK_GLASS_EMAIL") && e2eText.includes("Realtime"));
check("no committed E2E password literal", !e2eText.match(/E2E_BREAK_GLASS_PASSWORD\s*=|password\s*:\s*["'][^"']+["']/i));
check("Playwright config exists", exists("playwright.config.mjs"));
const pw = read("playwright.config.mjs");
check("Playwright failures retain diagnostics", pw.includes("retain-on-failure") && pw.includes("only-on-failure"));
check("Playwright forbids accidental test.only", pw.includes("forbidOnly: true"));
check("testing operations are documented", exists("docs/TESTING.md") && read("docs/TESTING.md").includes("NOBYPASSRLS") && read("docs/TESTING.md").includes("E2E_ALLOW_NONLOCAL"));

const testTree = [...unitFiles.map((f) => `tests/unit/${f}`), ...integrationFiles.map((f) => `tests/integration/${f}`), ...e2eFiles.map((f) => `tests/e2e/${f}`)];
for (const file of testTree) {
  const source = read(file);
  check(`no focused-only test committed: ${file}`, !/\b(?:test|describe)\.only\s*\(/.test(source));
}

if (failures.length) {
  console.error(`R9 testing foundation audit failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`R9 testing foundation audit passed (${passes.length}/${passes.length}).`);
console.log(`- ${unitFiles.length} unit suites`);
console.log(`- ${integrationFiles.length} PostgreSQL integration suites`);
console.log(`- ${e2eFiles.length} Playwright E2E specs`);
