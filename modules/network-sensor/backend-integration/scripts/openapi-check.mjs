#!/usr/bin/env node
/**
 * Structural validation of the PROPOSED OpenAPI fragment for the network
 * producer/consumer API. Verifies every documented route exists with the
 * closed error model and pagination bounds declared.
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const doc = JSON.parse(readFileSync(join(here, "../openapi/network-proposed.json"), "utf8"));

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

check(doc.openapi === "3.1.0", "openapi version must be 3.1.0");
check(doc.info.title.includes("PROPOSED"), "title must be marked PROPOSED");

const paths = doc.paths ?? {};
const requiredPaths = [
  "/api/network/v1/sensors/register",
  "/api/network/v1/sensors/{sensorId}/heartbeat",
  "/api/network/v1/observations/batch",
];
for (const route of requiredPaths) {
  check(paths[route] !== undefined, `missing producer route ${route}`);
}
check(paths["/api/network/v1/observations/batch"]?.post !== undefined, "batch route must be POST");

const errorCodes = doc.components?.schemas?.NetworkApiError?.properties?.error?.properties?.code?.enum;
check(Array.isArray(errorCodes) && errorCodes.length === 10, "NetworkApiError.code must be a closed enum of 10 codes");
const expectedCodes = [
  "MALFORMED", "UNSUPPORTED_SCHEMA", "AUTHENTICATION_FAILED", "SCOPE_MISMATCH",
  "PERMISSION_DENIED", "DUPLICATE", "RATE_LIMITED", "PROVIDER_UNAVAILABLE",
  "RETRYABLE_STORAGE_FAILURE", "PERMANENT_REJECTION",
];
for (const code of expectedCodes) {
  check(errorCodes?.includes(code), `error enum missing ${code}`);
}

const pageSize = doc.components?.schemas?.NetworkListQuery?.properties?.pageSize;
check(pageSize?.minimum === 1 && pageSize?.maximum === 250, "pageSize bounds must be 1..250");
check(
  doc.components?.schemas?.NetworkObservationEnvelopeV1?.properties?.observations?.maxItems === 1000,
  "envelope observations maxItems must be 1000",
);
check(
  doc.components?.schemas?.NetworkObservationEnvelopeV1?.additionalProperties === false,
  "envelope must reject additional properties",
);

if (failures.length > 0) {
  console.error(`openapi:check FAILED (${failures.length}):`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log("openapi:check OK — routes, closed error enum, and pagination bounds verified");
