import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const rootPath = fileURLToPath(root);
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const errors = [];

for (const section of ["dependencies", "devDependencies"]) {
  for (const [name, version] of Object.entries(packageJson[section] ?? {})) {
    if (version === "latest" || /^[~^*]/.test(version))
      errors.push(`${section}.${name} is not pinned exactly (${version}).`);
  }
}

for (const script of [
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
  "db:migrate",
]) {
  if (!packageJson.scripts?.[script]) errors.push(`Missing npm script: ${script}`);
}

const appConstants = await readFile(new URL("../src/constants/app.ts", import.meta.url), "utf8");
if (!appConstants.includes(`"${packageJson.version}"`))
  errors.push(`Application version fallback does not match package.json (${packageJson.version}).`);

const nextConfig = await readFile(new URL("../next.config.ts", import.meta.url), "utf8");
if (!nextConfig.includes("turbopack: { root: process.cwd() }"))
  errors.push("next.config.ts must pin Turbopack to the current project root.");

const liveNetwork = [
  await readFile(new URL("../src/services/operational-views.service.ts", import.meta.url), "utf8"),
  await readFile(new URL("../src/services/operational-network.service.ts", import.meta.url), "utf8"),
].join("\n");
for (const value of ["network_connection", "getLiveNetwork", "getLiveNetworkSensors"]) {
  if (!liveNetwork.includes(value)) errors.push(`Endpoint-backed Network workspace is missing ${value}.`);
}
const agentFactory = await readFile(
  new URL("../src/features/agents/providers/agent-provider-factory.ts", import.meta.url),
  "utf8",
);
for (const value of ["postgres", "ApiAgentDataProvider", "Unsupported live Agent provider mode"]) {
  if (!agentFactory.includes(value)) errors.push(`Live Agent provider factory is missing ${value}.`);
}

for (const file of [
  ".npmrc",
  "Dockerfile",
  "docker-compose.yml",
  "START-INSIDEER-EYE.ps1",
  "contracts/agent/dashboard-agent-contract.json",
  "contracts/agent/compatibility.json",
  "openapi/insideer-eye-api.yaml",
  "src/types/tenancy.ts",
]) {
  try {
    await stat(new URL(`../${file}`, import.meta.url));
  } catch {
    errors.push(`Missing required live file: ${file}`);
  }
}

for (const forbidden of [
  "native-agent",
  "BUILD-NATIVE-AGENT.ps1",
  "CONNECT-NATIVE-AGENT.ps1",
  "SETUP-NATIVE-AGENT.ps1",
]) {
  try {
    await stat(new URL(`../${forbidden}`, import.meta.url));
    errors.push(`Dashboard release must not bundle external Agent implementation: ${forbidden}`);
  } catch {}
}

async function walk(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await walk(path)));
    else output.push(path);
  }
  return output;
}

const srcRoot = fileURLToPath(new URL("../src", import.meta.url));
const srcFiles = (await walk(srcRoot)).filter((file) => /\.(ts|tsx)$/.test(file));
for (const file of srcFiles) {
  const source = await readFile(file, "utf8");
  const display = relative(rootPath, file).replaceAll("\\", "/");
  if (display.startsWith("src/features/") && /from ["']@\/mocks\//.test(source))
    errors.push(`${display} imports mock data directly; use a service/API adapter.`);
  if (display.startsWith("src/features/") && /fetch\(["']\/api\//.test(source))
    errors.push(`${display} calls an API route directly; use a centralized client adapter.`);
}

const routeFiles = srcFiles.filter((file) => {
  const display = relative(rootPath, file).replaceAll("\\", "/");
  return display.startsWith("src/app/api/") && display.endsWith("/route.ts");
});
const networkProducerRoutes = new Map([
  ["src/app/api/network-sensor/v1/enroll/route.ts", "enroll"],
  ["src/app/api/network-sensor/v1/heartbeat/route.ts", "heartbeat"],
  ["src/app/api/network-sensor/v1/observations/batches/route.ts", "observations"],
]);
const networkHandler = await readFile(new URL("../src/services/network-sensor/producer-handler.ts", import.meta.url), "utf8");
for (const file of routeFiles) {
  const source = await readFile(file, "utf8");
  const display = relative(rootPath, file).replaceAll("\\", "/");
  const networkKind = networkProducerRoutes.get(display);
  const scopedNetworkFactory = networkKind && source.includes('from "@/services/network-sensor/producer-handler"')
    && source.includes(`export const POST = createNetworkProducerHandler("${networkKind}")`)
    && networkHandler.includes("await authenticateNetworkRequest(") && networkHandler.includes("await enrollNetworkSensor(")
    && networkHandler.includes("if (!configuration.enabled)");
  const publicRoute =
    display.includes("/api/auth/login/") ||
    display.includes("/api/auth/register-request/") ||
    display.includes("/api/auth/oidc/start/") ||
    display.includes("/api/auth/oidc/status/") ||
    display.includes("/api/auth/oidc/callback/") ||
    display.includes("/api/agent/v1/enroll/") ||
    display.includes("/api/health/");
  if (
    !publicRoute &&
    !scopedNetworkFactory &&
    !/authenticateApi|authorizeApi|authenticateCollector|authenticateAgent|authenticateScheduledHuntRunner|authenticatePlatformScheduler|authenticateIntegrationConnector|authenticateGaHarness|authenticateDetectionEfficacyHarness|authenticateRemediationProvider|getCurrentUser|SESSION_COOKIE_NAME|handleAIAnalysisRequest|handleAgentDetailGet/.test(
      source,
    )
  )
    errors.push(`${display} does not declare an authentication boundary.`);
}

if (errors.length) {
  console.error("Static live validation failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(
  `Static live validation passed for ${srcFiles.length} TypeScript files and ${routeFiles.length} API routes.`,
);
