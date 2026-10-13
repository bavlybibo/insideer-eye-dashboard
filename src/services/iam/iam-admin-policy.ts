import type { IamAdminMode } from "@/types/iam-admin";

export type AssignmentWritePolicyInput = {
  mode: IamAdminMode;
  roleAssignable: boolean;
  legacyCompatibilityRole: boolean;
  subjectKind: "USER" | "GROUP" | "SERVICE" | "BREAK_GLASS";
  selfEscalation: boolean;
  scopeContained: boolean;
  delegationQualified: boolean;
  independentApprovalPresent: boolean;
  privilegedAdditions: number;
};

export function evaluateAssignmentWritePolicy(input: AssignmentWritePolicyInput) {
  const reasons: string[] = [];
  if (input.mode !== "TARGET") reasons.push("Target authorization is not enforcing in this environment.");
  if (!input.roleAssignable || input.legacyCompatibilityRole) {
    reasons.push("Migration compatibility roles cannot receive new assignments.");
  }
  if (input.subjectKind === "BREAK_GLASS") {
    reasons.push("Break-glass principals cannot receive normal role assignments.");
  }
  if (input.subjectKind === "SERVICE") {
    reasons.push("Service principals cannot receive human role assignments.");
  }
  if (input.selfEscalation) {
    reasons.push("A principal cannot grant privileged authority to itself, directly or through a group.");
  }
  if (!input.scopeContained) reasons.push("The requested scope exceeds the caller administration boundary.");
  if (!input.delegationQualified) {
    reasons.push("A qualified delegation workflow is not configured; assignment commitment is unavailable.");
  }
  if (input.privilegedAdditions > 0 && !input.independentApprovalPresent) {
    reasons.push("Privileged authority requires an independent approver.");
  }
  return { allowed: reasons.length === 0, reasons };
}

export function isCanonicalPermissionId(value: string) {
  return /^[a-z][a-z0-9_.]*$/u.test(value) && !value.includes("*");
}

export function canEditProviderOwnedValue(ownership: "LOCAL" | "EXTERNAL") {
  return ownership === "LOCAL";
}

export function canOpenInteractiveSession(principalKind: "USER" | "SERVICE" | "BREAK_GLASS" | "SYSTEM") {
  return principalKind === "USER" || principalKind === "BREAK_GLASS";
}

export function canMutateRole(input: {
  kind: "BUILT_IN" | "CUSTOM";
  expectedVersion: number;
  currentVersion: number;
  delegationQualified: boolean;
}) {
  return input.kind === "CUSTOM" && input.expectedVersion === input.currentVersion && input.delegationQualified;
}
