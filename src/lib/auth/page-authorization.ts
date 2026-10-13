import "server-only";

import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { compareAuthorization, enforcementAllows, iamAuthorizationMode } from "@/services/iam/authorization.service";
import type { Permission } from "@/types/auth";

export async function requirePagePermission(permission: Permission) {
  const verified = await getCurrentAuthSession();
  if (!verified) redirect("/login");

  const legacyAllowed = hasPermission(verified.user.role, permission);
  const mode = iamAuthorizationMode();
  const comparison = mode !== "LEGACY"
    ? await compareAuthorization(
      {
        principal: {
          kind: verified.session.authenticationMethod === "break_glass" ? "BREAK_GLASS" : "USER",
          compatibilityUserId: verified.user.id,
          expectedPrincipalId: verified.session.targetPrincipalId,
          expectedMembershipId: verified.session.targetMembershipId,
          expectedAuthorityRevision: verified.session.targetAuthorityRevision,
        },
        permission,
        scope: verified.user,
        context: {
          interactive: true,
          authenticationMethod: verified.session.authenticationMethod,
          mfa: verified.session.mfaAuthenticated,
          ...(verified.session.stepUpPurpose ? { stepUpPurpose: verified.session.stepUpPurpose } : {}),
        },
      },
      legacyAllowed,
      "READ",
    )
    : null;
  if (!enforcementAllows(mode, legacyAllowed, comparison?.target.effect)) redirect("/unauthorized");
  return verified.user;
}
