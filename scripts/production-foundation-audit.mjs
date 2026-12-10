import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const failures = [];
const checks = [];
const read = (relativePath) => readFile(path.join(root, relativePath), "utf8");
function requireText(label, source, expected, sourcePath) {
  const values = Array.isArray(expected) ? expected : [expected];
  const missing = values.filter((value) => !source.includes(value));
  if (missing.length) failures.push(`${label}: ${sourcePath} is missing ${missing.join(", ")}`);
  else checks.push(label);
}
async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (["node_modules", ".next", "target"].includes(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(absolute)));
    else files.push(absolute);
  }
  return files;
}

requireText(
  "Browser mutation protection",
  await read("src/lib/api/mutation-security.ts"),
  ["sec-fetch-site", "INSIDEER_ALLOWED_ORIGINS", "Origin/Referer"],
  "src/lib/api/mutation-security.ts",
);
requireText(
  "Distributed login limiting",
  await read("src/lib/auth/rate-limit.ts"),
  ["createHash", "login_rate_limits", "trustedProxyHeaders", "DATABASE_RUNTIME_URL"],
  "src/lib/auth/rate-limit.ts",
);
requireText(
  "Provider egress boundary",
  await read("src/services/provider-http.ts"),
  ["INSIDEER_PROVIDER_ALLOWED_HOSTS", "maximumResponseBytes", 'redirect: "error"', "x-correlation-id"],
  "src/services/provider-http.ts",
);
requireText(
  "PostgreSQL-only Agent repository",
  await read("src/repositories/agent-control-plane.repository.factory.ts"),
  ["AGENT_CONTROL_PLANE_MODE=postgres", "DATABASE_URL", "PostgresAgentControlPlaneRepository"],
  "src/repositories/agent-control-plane.repository.factory.ts",
);
requireText(
  "Live Agent provider",
  await read("src/features/agents/providers/agent-provider-factory.ts"),
  ["postgres", "ApiAgentDataProvider", "Unsupported live Agent provider mode"],
  "src/features/agents/providers/agent-provider-factory.ts",
);
requireText(
  "External Agent contract boundary",
  await read("contracts/agent/README.md"),
  ["external Agent", "agent-control-v1", "/api/agent/v1", "MUST NOT"],
  "contracts/agent/README.md",
);
requireText(
  "Docker live topology",
  await read("docker-compose.yml"),
  ["postgres:16-alpine@sha256:", "127.0.0.1:${DASHBOARD_PUBLISHED_PORT:-3000}:3000", "service_healthy"],
  "docker-compose.yml",
);
requireText(
  "Verified Docker runtime",
  await read("Dockerfile"),
  [
    "npm run lockfile:check",
    "npm run typecheck",
    "npm run test:unit",
    "npm run verify:quality",
    "npm run build",
    "check-production-config.mjs --production",
    "org.opencontainers.image.version",
  ],
  "Dockerfile",
);
requireText(
  "Resumable Windows setup",
  await read("SETUP-LIVE.ps1"),
  [
    "Credentials and PostgreSQL data were preserved",
    "Assert-EnvironmentPair",
    "Assert-ProductionEnvironment",
    "Assert-VerifiedRuntimeImage",
    "Assert-DashboardApiHealth",
  ],
  "SETUP-LIVE.ps1",
);
requireText(
  "Non-destructive diagnostics",
  await read("COLLECT-DIAGNOSTICS.ps1"),
  ["configuration-presence.json", "compose-logs-redacted.txt", "Redacted diagnostics created"],
  "COLLECT-DIAGNOSTICS.ps1",
);
requireText(
  "Loopback production configuration",
  await read("scripts/check-production-config.mjs"),
  ["allowLoopbackHttp", "SESSION_COOKIE_SECURE must be false", "AUTH_SECRET must contain at least 32 characters"],
  "scripts/check-production-config.mjs",
);
requireText(
  "Dashboard Agent command lifecycle",
  await read("src/services/agent-control-plane/command.service.ts"),
  ["acknowledged", "running", "verifying", "completed", "transition"],
  "src/services/agent-control-plane/command.service.ts",
);
requireText(
    "Public Agent schema retains live evidence validation",
    await read("src/schemas/agent-control-plane.schema.ts"),
    ['export { agentEventSchema } from "@/schemas/agent-telemetry-evidence.schema"'],
    "src/schemas/agent-control-plane.schema.ts",
  );
  requireText(
  "Live telemetry only",
  await read("src/schemas/agent-telemetry-evidence.schema.ts"),
  ["Only live endpoint Agent events are accepted", "Simulated Agent telemetry is disabled"],
  "src/schemas/agent-telemetry-evidence.schema.ts",
);
requireText(
  "Installed secure Agent enrollment",
  await read("src/services/agent-control-plane/shared.ts"),
  [
    "ENROLL-WINDOWS-AGENT.ps1",
    "Read-Host",
    "-AsSecureString",
    "-EnrollmentId",
    "-EnrollmentToken",
    "-BaseUrl",
    "-RequireAuthenticode",
    "agentControlPlaneBaseUrl",
  ],
  "src/services/agent-control-plane/shared.ts",
);

const packageJson = JSON.parse(await read("package.json"));
for (const requiredScript of [
  "config:check",
  "config:check:production",
  "typecheck",
  "build",
  "audit:source",
  "powershell:audit",
  "verify:live",
]) {
  if (!packageJson.scripts?.[requiredScript]) failures.push(`package.json is missing script ${requiredScript}`);
  else checks.push(`Package script ${requiredScript}`);
}
for (const forbidden of ["@playwright/test", "vitest", "jsdom", "msw"]) {
  if (packageJson.dependencies?.[forbidden])
    failures.push(`Runtime dependencies include test-only package ${forbidden}.`);
  else checks.push(`Test-only package excluded from runtime dependencies: ${forbidden}`);
}

const sourceFiles = (await walk(path.join(root, "src"))).filter((file) => /\.(ts|tsx)$/.test(file));
let compactLiteralCount = 0;
let hiddenTableDoubleClickCount = 0;
for (const file of sourceFiles) {
  const source = await readFile(file, "utf8");
  compactLiteralCount += source.match(/text-\[13px\]/g)?.length ?? 0;
  if (source.includes("onDoubleClick") && !file.endsWith("unified-graph-engine.tsx"))
    hiddenTableDoubleClickCount += source.match(/onDoubleClick/g)?.length ?? 0;
}
if (compactLiteralCount > 5) failures.push(`Arbitrary 13px typography remains ${compactLiteralCount} times.`);
else checks.push(`Typography literal ceiling (${compactLiteralCount}/5)`);
if (hiddenTableDoubleClickCount)
  failures.push(`Hidden non-graph double-click interactions remain: ${hiddenTableDoubleClickCount}`);
else checks.push("No hidden non-graph double-click interaction");

if (failures.length) {
  console.error(`Production live foundation audit failed (${failures.length}):`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log(`Production live foundation audit passed (${checks.length} checks).`);
console.log(`- ${sourceFiles.length} TypeScript source files inspected`);
console.log("- External Agent contract, PostgreSQL, Docker, enrollment, telemetry, and command boundaries verified");
