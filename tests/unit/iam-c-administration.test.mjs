import assert from "node:assert/strict";
import test from "node:test";

import {
  canEditProviderOwnedValue,
  canMutateRole,
  canOpenInteractiveSession,
  evaluateAssignmentWritePolicy,
  isCanonicalPermissionId,
} from "../../src/services/iam/iam-admin-policy.ts";

const baseline = {
  mode: "TARGET",
  roleAssignable: true,
  legacyCompatibilityRole: false,
  subjectKind: "USER",
  selfEscalation: false,
  scopeContained: true,
  delegationQualified: true,
  independentApprovalPresent: true,
  privilegedAdditions: 0,
};

test("IAM-C allows only a fully bounded assignment policy", () => {
  assert.deepEqual(evaluateAssignmentWritePolicy(baseline), { allowed: true, reasons: [] });
});

test("IAM-C denies direct and group-path self escalation", () => {
  const direct = evaluateAssignmentWritePolicy({ ...baseline, selfEscalation: true, privilegedAdditions: 1 });
  const groupPath = evaluateAssignmentWritePolicy({ ...baseline, subjectKind: "GROUP", selfEscalation: true, privilegedAdditions: 1 });
  assert.equal(direct.allowed, false);
  assert.equal(groupPath.allowed, false);
  assert.match(direct.reasons.join(" "), /cannot grant privileged authority to itself/u);
});

test("IAM-C denies environment-to-organization or tenant scope widening", () => {
  const decision = evaluateAssignmentWritePolicy({ ...baseline, scopeContained: false });
  assert.equal(decision.allowed, false);
  assert.match(decision.reasons.join(" "), /exceeds the caller administration boundary/u);
});

test("IAM-C denies legacy compatibility assignment and unqualified delegation", () => {
  const legacy = evaluateAssignmentWritePolicy({ ...baseline, legacyCompatibilityRole: true });
  const delegation = evaluateAssignmentWritePolicy({ ...baseline, delegationQualified: false });
  assert.equal(legacy.allowed, false);
  assert.equal(delegation.allowed, false);
});

test("IAM-C denies privileged assignment without an independent approver", () => {
  const decision = evaluateAssignmentWritePolicy({ ...baseline, privilegedAdditions: 2, independentApprovalPresent: false });
  assert.equal(decision.allowed, false);
  assert.match(decision.reasons.join(" "), /independent approver/u);
});

test("IAM-C permission IDs reject wildcards and malformed values", () => {
  assert.equal(isCanonicalPermissionId("incidents.manage"), true);
  assert.equal(isCanonicalPermissionId("*"), false);
  assert.equal(isCanonicalPermissionId("admin.*"), false);
  assert.equal(isCanonicalPermissionId("Unknown Permission"), false);
});

test("IAM-C external ownership and principal-kind boundaries fail closed", () => {
  assert.equal(canEditProviderOwnedValue("EXTERNAL"), false);
  assert.equal(canEditProviderOwnedValue("LOCAL"), true);
  assert.equal(canOpenInteractiveSession("SERVICE"), false);
  assert.equal(canOpenInteractiveSession("SYSTEM"), false);
  assert.equal(evaluateAssignmentWritePolicy({ ...baseline, subjectKind: "BREAK_GLASS" }).allowed, false);
  assert.equal(evaluateAssignmentWritePolicy({ ...baseline, subjectKind: "SERVICE" }).allowed, false);
});

test("IAM-C role mutation rejects built-ins, stale versions and absent delegation", () => {
  assert.equal(canMutateRole({ kind: "BUILT_IN", expectedVersion: 4, currentVersion: 4, delegationQualified: true }), false);
  assert.equal(canMutateRole({ kind: "CUSTOM", expectedVersion: 4, currentVersion: 5, delegationQualified: true }), false);
  assert.equal(canMutateRole({ kind: "CUSTOM", expectedVersion: 5, currentVersion: 5, delegationQualified: false }), false);
  assert.equal(canMutateRole({ kind: "CUSTOM", expectedVersion: 5, currentVersion: 5, delegationQualified: true }), true);
});
