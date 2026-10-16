import assert from "node:assert/strict";
import test from "node:test";

import { oidcAssuranceFromClaims } from "../../src/lib/auth/oidc-assurance-core.ts";

function claims(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return { iss: "https://idp.example", aud: "client", sub: "subject", exp: now + 300, iat: now, auth_time: now, amr: ["pwd", "mfa"], ...overrides };
}

test("step-up accepts configured MFA evidence with explicit auth_time", () => {
  const assurance = oidcAssuranceFromClaims(claims(), { allowedAmr: "mfa", allowedAcr: "", purpose: "remote_control" });
  assert.equal(assurance.mfa, true);
  assert.equal(assurance.authTimeVerified, true);
  assert.equal(assurance.stepUpPurpose, "remote_control");
});

test("step-up rejects MFA-looking token without auth_time", () => {
  const input = claims();
  delete input.auth_time;
  assert.throws(() => oidcAssuranceFromClaims(input, { allowedAmr: "mfa", allowedAcr: "", purpose: "remote_elevation" }), /auth_time/);
});

test("step-up rejects token without configured MFA evidence", () => {
  assert.throws(() => oidcAssuranceFromClaims(claims({ amr: ["pwd"] }), { allowedAmr: "mfa", allowedAcr: "", purpose: "remote_it_action" }), /requires MFA evidence/);
});

test("future auth_time is rejected fail-closed", () => {
  const now = Math.floor(Date.now() / 1000);
  assert.throws(() => oidcAssuranceFromClaims(claims({ auth_time: now + 600 }), { allowedAmr: "mfa", allowedAcr: "" }), /auth_time claim is invalid/);
});
