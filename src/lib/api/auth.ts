import { CONTROL_PLANE_ENVIRONMENTS } from "@/config/tenant-defaults";
import { hasPermission } from "@/config/rbac";
import { getCurrentAuthSession } from "@/lib/auth/session";
import { authenticateServiceAccountRequest } from "@/lib/api/service-account-auth";
import { validateMutationRequest } from "@/lib/api/mutation-security";
import { compareAuthorization, enforcementAllows, iamAuthorizationMode } from "@/services/iam/authorization.service";
import type { Permission } from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function resolveAuthorizedScope(user: SessionUser, request?: Request): EntityScope | null {
  const requestedEnvironmentId = request?.headers.get("x-environment-id");
  if (!requestedEnvironmentId) return user;

  const environment = CONTROL_PLANE_ENVIRONMENTS.find(
    (item) =>
      item.id === requestedEnvironmentId &&
      item.tenantId === user.tenantId &&
      item.organizationId === user.organizationId,
  );
  if (!environment) return null;

  return {
    tenantId: user.tenantId,
    organizationId: user.organizationId,
    environmentId: environment.id,
  };
}

export async function authenticateApi(request?: Request) {
  if (request) {
    const mutationSecurity = validateMutationRequest(request);
    if (!mutationSecurity.ok) return mutationSecurity;
  }

  if (request) {
    const serviceAccount = await authenticateServiceAccountRequest(request);
    if (serviceAccount) {
      if (!serviceAccount.ok) return serviceAccount;
      const account = serviceAccount.account;
      return {
        ok: true as const,
        principalType: "service_account" as const,
        serviceAccount: account,
        user: {
          id: account.id,
          name: account.name,
          email: `${account.id}@service-account.insideer.invalid`,
          role: "employee" as const,
          roleLabel: "Service Account",
          initials: "SA",
          department: "Platform Services",
          tenantId: account.tenantId,
          organizationId: account.organizationId,
          environmentId: account.environmentId,
        },
        scope: {
          tenantId: account.tenantId,
          organizationId: account.organizationId,
          environmentId: account.environmentId,
        },
      };
    }
  }

  const verified = await getCurrentAuthSession();
  const user = verified?.user;
  if (!user || !verified) {
    return { ok: false as const, status: 401, message: "Authentication required." };
  }
  const scope = resolveAuthorizedScope(user, request);
  if (!scope) {
    return {
      ok: false as const,
      status: 403,
      message: "The requested environment is outside the current tenant boundary.",
    };
  }
  return { ok: true as const, principalType: "user" as const, user, scope, session: verified.session };
}

export async function authorizeApi(permission: Permission, request?: Request) {
  const authenticated = await authenticateApi(request);
  if (!authenticated.ok) return authenticated;
  const operationKind =
    request && !["GET", "HEAD"].includes(request.method) ? ("MUTATION" as const) : ("READ" as const);
  const correlationHeader = request?.headers.get("x-correlation-id") ?? request?.headers.get("x-request-id");
  const correlationId =
    correlationHeader && /^[a-zA-Z0-9_.:-]{1,128}$/u.test(correlationHeader) ? correlationHeader : undefined;
  if (authenticated.principalType === "service_account") {
    const legacyAllowed = authenticated.serviceAccount.permissions.some((value) => value === permission);
    const mode = iamAuthorizationMode();
    const comparison = mode !== "LEGACY"
      ? await compareAuthorization(
        {
          principal: { kind: "SERVICE", serviceAccountId: authenticated.serviceAccount.id },
          permission,
          scope: authenticated.scope,
          context: { interactive: false, authenticationMethod: "service" },
        },
        legacyAllowed,
        operationKind,
        correlationId,
      )
      : null;
    if (!enforcementAllows(mode, legacyAllowed, comparison?.target.effect)) {
      return {
        ok: false as const,
        status: 403,
        message: "The service account is not authorized for this operation.",
      };
    }
    return authenticated;
  }
  const legacyAllowed = hasPermission(authenticated.user.role, permission);
  const mode = iamAuthorizationMode();
  const comparison = mode !== "LEGACY"
    ? await compareAuthorization(
      {
        principal: {
          kind: authenticated.session.authenticationMethod === "break_glass" ? "BREAK_GLASS" : "USER",
          compatibilityUserId: authenticated.user.id,
          expectedPrincipalId: authenticated.session.targetPrincipalId,
          expectedMembershipId: authenticated.session.targetMembershipId,
          expectedAuthorityRevision: authenticated.session.targetAuthorityRevision,
        },
        permission,
        scope: authenticated.scope,
        context: {
          interactive: true,
          authenticationMethod: authenticated.session.authenticationMethod,
          mfa: authenticated.session.mfaAuthenticated,
          ...(authenticated.session.stepUpPurpose
            ? { stepUpPurpose: authenticated.session.stepUpPurpose }
            : {}),
        },
      },
      legacyAllowed,
      operationKind,
      correlationId,
    )
    : null;
  if (!enforcementAllows(mode, legacyAllowed, comparison?.target.effect)) {
    return {
      ok: false as const,
      status: 403,
      message: "The current authority does not permit this operation.",
    };
  }
  return authenticated;
}
