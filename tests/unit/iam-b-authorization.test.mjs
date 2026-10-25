import assert from "node:assert/strict";
import test from "node:test";

import { enforcementAllows, evaluateTargetAuthorization } from "../../src/services/iam/authorization-core.ts";

const scope = {
  tenantId: "tenant-a",
  organizationId: "org-a",
  environmentId: "env-a",
};

function request(overrides = {}) {
  return {
    principal: { kind: "USER", compatibilityUserId: "user-a" },
    permission: "dashboard.view",
    scope,
    ...overrides,
  };
}

function facts(overrides = {}) {
  return {
    principal: { id: "principal-a", kind: "USER", state: "ACTIVE" },
    membership: { id: "membership-a", state: "ACTIVE", authority_revision: 7 },
    scopeAllowed: true,
    permission: {
      privileged: false,
      policy_required: false,
      service_account_compatible: false,
      catalog_version: "1.0.0",
    },
    assignments: {
      has_assignment: true,
      has_current_assignment: true,
      permission_granted: true,
    },
    ...overrides,
  };
}

test("IAM-B exact target authority allows an in-scope explicit grant", () => {
  const result = evaluateTargetAuthorization(request(), facts());
  assert.equal(result.effect, "ALLOW");
  assert.equal(result.reasonCode, "AUTHORIZED");
  assert.equal(result.authorityRevision, 7);
});

test("IAM-B decision taxonomy denies missing, inactive, out-of-scope, and stale authority", () => {
  const cases = [
    [facts({ principal: null }), "TARGET_NOT_MIGRATED"],
    [facts({ principal: { id: "principal-a", kind: "USER", state: "DISABLED" } }), "PRINCIPAL_INACTIVE"],
    [facts({ membership: { id: "membership-a", state: "SUSPENDED", authority_revision: 7 } }), "MEMBERSHIP_INACTIVE"],
    [facts({ scopeAllowed: false }), "SCOPE_NOT_ALLOWED"],
  ];
  for (const [candidate, reason] of cases) {
    assert.deepEqual(
      {
        effect: evaluateTargetAuthorization(request(), candidate).effect,
        reason: evaluateTargetAuthorization(request(), candidate).reasonCode,
      },
      { effect: "DENY", reason },
    );
  }
  const stale = request({
    principal: {
      kind: "USER",
      expectedPrincipalId: "principal-a",
      expectedMembershipId: "membership-a",
      expectedAuthorityRevision: 6,
    },
  });
  assert.equal(evaluateTargetAuthorization(stale, facts()).reasonCode, "AUTHORITY_STALE");
});

test("IAM-B denies resource scope mismatches before a protected operation", () => {
  const result = evaluateTargetAuthorization(request({ resourceScope: { ...scope, environmentId: "env-b" } }), facts());
  assert.deepEqual(
    { effect: result.effect, reason: result.reasonCode },
    {
      effect: "DENY",
      reason: "RESOURCE_SCOPE_MISMATCH",
    },
  );
});

test("IAM-B distinguishes missing, expired, and insufficient assignments", () => {
  assert.equal(
    evaluateTargetAuthorization(
      request(),
      facts({
        assignments: {
          has_assignment: false,
          has_current_assignment: false,
          permission_granted: false,
        },
      }),
    ).reasonCode,
    "NO_ASSIGNMENT",
  );
  assert.equal(
    evaluateTargetAuthorization(
      request(),
      facts({
        assignments: {
          has_assignment: true,
          has_current_assignment: false,
          permission_granted: false,
        },
      }),
    ).reasonCode,
    "ASSIGNMENT_EXPIRED",
  );
  assert.equal(
    evaluateTargetAuthorization(
      request(),
      facts({
        assignments: {
          has_assignment: true,
          has_current_assignment: true,
          permission_granted: false,
        },
      }),
    ).reasonCode,
    "PERMISSION_NOT_GRANTED",
  );
});

test("IAM-B service principals cannot use interactive or human-only authority", () => {
  const serviceRequest = request({
    principal: { kind: "SERVICE", serviceAccountId: "service-a" },
    context: { interactive: true },
  });
  const serviceFacts = facts({
    principal: { id: "principal-service", kind: "SERVICE", state: "ACTIVE" },
    permission: {
      privileged: false,
      policy_required: false,
      service_account_compatible: true,
      catalog_version: "1.0.0",
    },
  });
  assert.equal(evaluateTargetAuthorization(serviceRequest, serviceFacts).reasonCode, "PRINCIPAL_KIND_NOT_ALLOWED");
  assert.equal(
    evaluateTargetAuthorization(
      { ...serviceRequest, context: { interactive: false } },
      facts({ principal: serviceFacts.principal }),
    ).reasonCode,
    "PRINCIPAL_KIND_NOT_ALLOWED",
  );
});

test("IAM-B service principals require a compatible permission, current assignment, and non-interactive context", () => {
  const serviceRequest = request({
    principal: { kind: "SERVICE", serviceAccountId: "service-a" },
    context: { interactive: false, authenticationMethod: "service" },
  });
  const serviceFacts = facts({
    principal: { id: "principal-service", kind: "SERVICE", state: "ACTIVE" },
    permission: {
      privileged: false,
      policy_required: false,
      service_account_compatible: true,
      catalog_version: "1.0.0",
    },
  });
  const allowed = evaluateTargetAuthorization(serviceRequest, serviceFacts);
  assert.equal(allowed.effect, "ALLOW");
  assert.deepEqual(allowed.authenticationContext, { interactive: false, method: "service" });
  assert.equal(
    evaluateTargetAuthorization(
      serviceRequest,
      facts({
        ...serviceFacts,
        assignments: { has_assignment: true, has_current_assignment: false, permission_granted: false },
      }),
    ).reasonCode,
    "ASSIGNMENT_EXPIRED",
  );
});

test("IAM-B decision authentication context is a typed safe summary", () => {
  const result = evaluateTargetAuthorization(
    request({
      context: {
        interactive: true,
        authenticationMethod: "oidc",
        mfa: true,
        stepUpPurpose: "remote_elevation",
      },
    }),
    facts(),
  );
  assert.deepEqual(result.authenticationContext, {
    interactive: true,
    method: "oidc",
    mfa: true,
    stepUpPurpose: "remote_elevation",
  });
});

test("IAM-B target enforcement keeps legacy deny as a compatibility veto", () => {
  assert.equal(enforcementAllows("LEGACY", true), true);
  assert.equal(enforcementAllows("SHADOW", true, "DENY"), true);
  assert.equal(enforcementAllows("TARGET", true, "ALLOW"), true);
  assert.equal(enforcementAllows("TARGET", true, "DENY"), false);
  assert.equal(enforcementAllows("TARGET", false, "ALLOW"), false);
  assert.equal(enforcementAllows("TARGET", false, "DENY"), false);
});

test("IAM-B policy-required grants remain a handoff, not a domain-policy bypass", () => {
  const result = evaluateTargetAuthorization(
    request(),
    facts({
      permission: {
        privileged: true,
        policy_required: true,
        service_account_compatible: false,
        catalog_version: "1.0.0",
      },
    }),
  );
  assert.equal(result.effect, "ALLOW");
  assert.equal(result.reasonCode, "AUTHORIZED_POLICY_REQUIRED");
  assert.equal(result.policyRequired, true);
});
