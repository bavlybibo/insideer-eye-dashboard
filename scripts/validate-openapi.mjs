import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = new URL("../", import.meta.url);
const rootPath = fileURLToPath(repositoryRoot);
const contractPath = new URL("../openapi/insideer-eye-api.yaml", import.meta.url);
const source = await readFile(contractPath, "utf8");
const errors = [];

if (!source.includes("openapi: 3.1.0")) {
  errors.push("OpenAPI version must be 3.1.0.");
}
if (/\t/.test(source)) {
  errors.push("OpenAPI contract must not contain tab indentation.");
}

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

function routePathFromFile(file) {
  const display = relative(join(rootPath, "src/app/api"), file).replaceAll("\\", "/");
  const withoutRoute = display.replace(/\/route\.ts$/, "");
  return `/${withoutRoute.replace(/\[([^\]]+)\]/g, "{$1}")}`;
}

const routeFiles = (await walk(join(rootPath, "src/app/api")))
  .filter((file) => file.replaceAll("\\", "/").endsWith("/route.ts"))
  .sort();
const expected = new Map();
for (const file of routeFiles) {
  const routeSource = await readFile(file, "utf8");
  const operations = [
    ...routeSource.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g),
    ...routeSource.matchAll(/export const (GET|POST|PUT|PATCH|DELETE)\s*=/g),
  ].map((match) => match[1].toLowerCase());
  expected.set(routePathFromFile(file), operations);
}

const lines = source.split(/\r?\n/);
const documentedPaths = new Map();
let currentPath;
for (const line of lines) {
  const pathMatch = line.match(/^  (\/[^:]+):\s*$/);
  if (pathMatch) {
    currentPath = pathMatch[1];
    documentedPaths.set(currentPath, new Set());
    continue;
  }
  const methodMatch = line.match(/^    (get|post|put|patch|delete):\s*$/);
  if (currentPath && methodMatch) {
    documentedPaths.get(currentPath)?.add(methodMatch[1]);
  }
  if (/^components:\s*$/.test(line)) currentPath = undefined;
}

for (const [path, operations] of expected) {
  const documented = documentedPaths.get(path);
  if (!documented) {
    errors.push(`Missing OpenAPI path: ${path}`);
    continue;
  }
  for (const operation of operations) {
    if (!documented.has(operation)) {
      errors.push(`Missing OpenAPI operation: ${operation.toUpperCase()} ${path}`);
    }
  }
}
for (const path of documentedPaths.keys()) {
  if (!expected.has(path)) {
    errors.push(`OpenAPI documents a route handler that does not exist: ${path}`);
  }
}

const schemaDefinitions = new Set(
  [...source.matchAll(/^    ([A-Za-z][A-Za-z0-9]+):\s*$/gm)].map((match) => match[1]),
);
const schemaReferences = new Set(
  [...source.matchAll(/#\/components\/schemas\/([A-Za-z][A-Za-z0-9]+)/g)].map(
    (match) => match[1],
  ),
);
for (const reference of schemaReferences) {
  if (!schemaDefinitions.has(reference)) {
    errors.push(`Missing OpenAPI schema definition: ${reference}`);
  }
}

for (const required of [
  "EntityScope",
  "SuccessEnvelope",
  "AcceptedEnvelope",
  "ErrorEnvelope",
  "DeviceActionRequest",
  "CreatePolicyInput",
  "UpdatePolicyInput",
  "AgentEnrollmentInput",
  "IncidentActionRequest",
  "UserActionRequest",
]) {
  if (!schemaDefinitions.has(required)) {
    errors.push(`Missing required OpenAPI schema: ${required}`);
  }
}

for (const required of [
  "Idempotency-Key",
  "VERSION_CONFLICT",
  "IDEMPOTENCY_CONFLICT",
  "PERMISSION_DENIED",
  "PROVIDER_UNAVAILABLE",
  "EXTERNAL_SERVICE_UNAVAILABLE",
  "tenantId",
  "organizationId",
  "environmentId",
]) {
  if (!source.includes(required)) {
    errors.push(`OpenAPI contract is missing required token: ${required}`);
  }
}

if (errors.length) {
  console.error("OpenAPI source-of-truth checks failed:\n- " + errors.join("\n- "));
  process.exit(1);
}

const operationCount = [...expected.values()].reduce(
  (total, operations) => total + operations.length,
  0,
);
console.log(
  `OpenAPI source-of-truth checks passed for ${expected.size} paths and ${operationCount} operations.`,
);
