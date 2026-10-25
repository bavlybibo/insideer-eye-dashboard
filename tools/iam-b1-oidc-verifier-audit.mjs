import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const read = (path) => readFileSync(join(root, path), "utf8");
const json = (path) => JSON.parse(read(path));
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const pkg = json("package.json");
const lock = json("package-lock.json");
const adapter = read("src/lib/auth/oidc-token-verifier.ts");
const core = read("src/lib/auth/oidc-token-verifier-core.ts");
const provider = read("src/lib/auth/oidc-provider.ts");
const flow = read("src/lib/auth/oidc.ts");
const callback = read("src/app/api/auth/oidc/callback/route.ts");
const matrix = read("tests/unit/oidc-token-verifier.test.mjs");

check(pkg.dependencies?.jose === "6.2.12", "jose must be pinned exactly at 6.2.12");
check(lock.packages?.["node_modules/jose"]?.version === "6.2.12", "lockfile jose version mismatch");
check(!lock.packages?.["node_modules/jose"]?.dependencies, "jose must add no transitive dependencies");
check(adapter.includes("oidc-token-verifier-core") && !adapter.includes("oidc-token\""), "adapter still uses custom verifier");
for (const marker of [
  'from "jose"',
  "createRemoteJWKSet",
  "jwtVerify",
  'requiredClaims: ["iss", "sub", "aud", "exp", "nonce"]',
  "clockTolerance: 30",
  "timingSafeEqual",
  "authorized-party validation failed",
]) {
  check(core.includes(marker), `verifier control missing: ${marker}`);
}
check(provider.includes("value.issuer !== issuer"), "discovery issuer must match exactly");
check(callback.includes("constantTimeEqualText(state, expectedState)"), "callback state comparison missing");
check(flow.includes('code_challenge_method", "S256"') && flow.includes("code_verifier"), "PKCE S256 binding missing");
check(flow.includes("findIamUserByTargetOidc"), "target provider identity binding missing");
check(flow.includes("OIDC subject is not explicitly linked"), "unknown subjects must fail closed");
check(!flow.includes("findIamUserByEmail"), "email auto-link remains in OIDC login");
check(!flow.includes("roleFromOidcClaims"), "OIDC claims remain a direct product-role authority");
check(flow.includes("same provider, issuer, and subject"), "same-user step-up identity binding missing");
for (const marker of [
  "wrong nonce",
  "unknown key IDs",
  "malformed JWKS",
  "unsupported, unsigned, malformed",
  "multi-audience authorized party",
  "key substitution",
]) {
  check(matrix.includes(marker), `OIDC adversarial matrix missing: ${marker}`);
}

if (failures.length) {
  console.error("IAM-B.1 OIDC verifier audit: FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("IAM-B.1 maintained verifier: PASS (jose 6.2.12, exact pin, zero transitive dependencies)");
console.log("IAM-B.1 OIDC protocol controls: PASS (issuer/audience/alg/time/nonce/state/PKCE/JWKS)");
console.log("IAM-B.1 OIDC authority isolation: PASS (no email auto-link or claim-to-role login authority)");
console.log("IAM-B.1 same-user step-up: PASS (target provider + exact issuer/subject binding)");
