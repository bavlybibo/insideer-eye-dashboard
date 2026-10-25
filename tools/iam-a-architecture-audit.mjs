import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function read(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) failures.push(message);
}

function extractStringLiterals(source, startPattern, endPattern, label) {
  const start = source.search(startPattern);
  assert(start >= 0, `${label}: start marker is missing`);
  if (start < 0) return [];

  const remainder = source.slice(start);
  const end = remainder.search(endPattern);
  assert(end >= 0, `${label}: end marker is missing`);
  if (end < 0) return [];

  return [...remainder.slice(0, end).matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function assertExactSet(actual, expected, label) {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  const missing = [...expectedSet].filter((value) => !actualSet.has(value));
  const extra = [...actualSet].filter((value) => !expectedSet.has(value));
  assert(missing.length === 0, `${label}: missing ${missing.join(", ")}`);
  assert(extra.length === 0, `${label}: unexpected ${extra.join(", ")}`);
}

const authSource = read("src/types/auth.ts");
const runtimePermissions = extractStringLiterals(
  authSource,
  /export type Permission\s*=/,
  /export type StepUpPurpose/,
  "runtime Permission union",
);

const enterpriseSecuritySource = read("src/types/enterprise-security.ts");
const serviceAccountPermissions = extractStringLiterals(
  enterpriseSecuritySource,
  /export const SERVICE_ACCOUNT_ALLOWED_PERMISSIONS\s*=/,
  /as const satisfies readonly Permission\[\]/,
  "service-account permission allowlist",
);

const catalog = JSON.parse(read("contracts/iam-permission-catalog-v1.json"));
const catalogPermissions = catalog.permissions ?? [];
const catalogIds = catalogPermissions.map((permission) => permission.id);
const scopeTypes = new Set(catalog.scope_types ?? []);

const networkMachinePermissions = ["network.observations.ingest", "network.sensor.heartbeat"];
assert(catalog.catalog_version === "1.1.0", "catalog: expected version 1.1.0");
assert(catalog.source_permission_type === "src/types/auth.ts#Permission", "catalog: source type is incorrect");
assert(
  runtimePermissions.length === 98,
  `runtime Permission union: expected 96 baseline + 2 Network IDs, found ${runtimePermissions.length}`,
);
assert(new Set(runtimePermissions).size === runtimePermissions.length, "runtime Permission union: duplicate ID");
assert(catalogIds.length === 98, `catalog: expected 98 entries, found ${catalogIds.length}`);
assert(new Set(catalogIds).size === catalogIds.length, "catalog: duplicate permission ID");
assertExactSet(catalogIds, runtimePermissions, "catalog/runtime permission parity");
assert(!catalogIds.some((id) => id.includes("*")), "catalog: wildcard permission is prohibited");
assertExactSet([...scopeTypes], ["tenant", "organization", "environment"], "catalog scope types");

for (const permission of catalogPermissions) {
  const prefix = `catalog permission ${permission.id ?? "<missing-id>"}`;
  assert(typeof permission.id === "string" && /^[a-z][a-z0-9_.]*$/.test(permission.id), `${prefix}: invalid ID`);
  assert(typeof permission.domain === "string" && permission.domain.length > 0, `${prefix}: domain is required`);
  assert(permission.id?.startsWith(`${permission.domain}.`), `${prefix}: domain must match the ID prefix`);
  assert(
    typeof permission.description === "string" && permission.description.trim().length > 0,
    `${prefix}: description is required`,
  );
  for (const field of ["privileged", "audit_required", "policy_required", "service_account_compatible"]) {
    assert(typeof permission[field] === "boolean", `${prefix}: ${field} must be boolean`);
  }
  assert(
    Array.isArray(permission.allowed_scope_types) && permission.allowed_scope_types.length > 0,
    `${prefix}: allowed_scope_types is required`,
  );
  assert(
    permission.allowed_scope_types?.every((scopeType) => scopeTypes.has(scopeType)),
    `${prefix}: allowed_scope_types contains an unknown scope`,
  );
}

const catalogServicePermissions = catalogPermissions
  .filter((permission) => permission.service_account_compatible)
  .map((permission) => permission.id);
// These two SERVICE permissions use independent sensor-bound credentials. The
// generic service-account credential allowlist must remain read-only.
assertExactSet(catalogServicePermissions, [...serviceAccountPermissions, ...networkMachinePermissions], "catalog/scoped machine permission parity");
assert(!networkMachinePermissions.some((id) => serviceAccountPermissions.includes(id)), "Network writes must not enter generic service-account allowlist");
for (const id of networkMachinePermissions) {
  const permission = catalogPermissions.find((row) => row.id === id);
  assertExactSet(permission?.allowed_scope_types ?? [], ["environment"], `${id} scope`);
  assert(permission?.audit_required && permission?.policy_required && permission?.service_account_compatible, `${id}: machine boundary requirements`);
}

const documentRequirements = {
  "docs/architecture/IAM_A_CURRENT_STATE.md": [
    "## Identity",
    "## Authentication",
    "## Authorization",
    "## Scope",
    "## Database and RLS",
    "## Audit",
  ],
  "docs/architecture/IAM_A_TARGET_ARCHITECTURE.md": [
    "## Target domain chain",
    "## Principals",
    "## Identities",
    "## Memberships and tenancy",
    "## Groups",
    "## Roles",
    "## Permissions",
    "## Scopes and role assignments",
    "## Sessions and authority freshness",
    "## Service accounts",
    "## Break glass",
    "## OIDC boundary",
    "## SCIM-ready boundary",
    "## Separation of duties",
    "IAM-B uses flat roles. No role inherits another role.",
    "A contextual or domain policy denial always wins.",
  ],
  "docs/architecture/IAM_A_THREAT_MODEL.md": [
    "| Threat | ATTACK | BOUNDARY | CONTROL | FAILURE MODE | TEST REQUIREMENT |",
    "| Tenant breakout",
    "| Stale session authority",
    "| Break-glass abuse",
    "| SCIM role injection",
    "| RLS/authorization disagreement",
  ],
  "docs/architecture/IAM_A_PERMISSION_MODEL.md": [
    "## Proposed built-in roles",
    "## Persona, role, and permission matrix",
    "## Permission-family matrix",
    "## Conflict semantics",
  ],
  "docs/architecture/IAM_A_MIGRATION_PLAN.md": [
    "## Phase 1: additive schema",
    "## Phase 8: shadow authorization",
    "## Phase 9: enforcement cutover",
    "## RLS compatibility",
    "## Rollout and rollback gates",
  ],
};

for (const [relativePath, requiredMarkers] of Object.entries(documentRequirements)) {
  const document = read(relativePath);
  for (const marker of requiredMarkers) {
    assert(document.includes(marker), `${relativePath}: missing required marker ${marker}`);
  }
}

if (failures.length > 0) {
  console.error("IAM-A architecture audit: FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`IAM-A permission catalog parity: PASS (${catalogIds.length} permissions)`);
console.log(`IAM-A scoped machine parity: PASS (${serviceAccountPermissions.length} generic read permissions + 2 independent Network writes)`);
console.log(`IAM-A architecture document invariants: PASS (${Object.keys(documentRequirements).length} documents)`);
console.log("IAM-A architecture audit: PASS");
