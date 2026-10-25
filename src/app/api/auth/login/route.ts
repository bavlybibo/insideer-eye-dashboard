import { createHash } from "node:crypto";

import { ROLE_HOME_ROUTES } from "@/config/rbac";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { validateMutationRequest } from "@/lib/api/mutation-security";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAccount } from "@/lib/auth/provider";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  getRequestIp,
  recordLoginFailure,
} from "@/lib/auth/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME, shouldUseSecureSessionCookie } from "@/lib/auth/session";
import { resolveTenantAuthContext, tenantAuthScopeKey } from "@/lib/auth/tenant-context";
import { loginCredentialsSchema } from "@/schemas/auth.schema";
import { iamUserToSessionUser, upsertIamUser } from "@/services/iam/directory.service";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { LoginCredentials } from "@/types/auth";

function emailFingerprint(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 20);
}

function safeReturnTo(value: string | undefined, fallback: string) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const mutationSecurity = validateMutationRequest(request);
  if (!mutationSecurity.ok) {
    return apiError(mutationSecurity.message, mutationSecurity.status, undefined, "ACCESS_DENIED", { correlationId });
  }

  let tenant;
  try {
    tenant = resolveTenantAuthContext(request.headers);
  } catch {
    return apiError(
      "This application hostname is not mapped to an authentication tenant.",
      421,
      undefined,
      "ACCESS_DENIED",
      { correlationId },
    );
  }

  const parsed = await parseJsonBody<LoginCredentials>(request, loginCredentialsSchema);
  if (!parsed.ok) {
    return apiError("Enter a valid work email and password.", 422, parsed.issues, "VALIDATION_FAILED", {
      correlationId,
      scope: tenant,
    });
  }

  const ip = getRequestIp(request);
  const throttleScope = tenantAuthScopeKey(tenant);
  const limit = await checkLoginRateLimit(parsed.data.email, ip, throttleScope);
  if (!limit.allowed) {
    return apiError(
      "Too many failed sign-in attempts. Try again later.",
      429,
      { retryAfterSeconds: limit.retryAfterSeconds },
      "RATE_LIMITED",
      {
        correlationId,
        scope: tenant,
        headers: { "retry-after": String(limit.retryAfterSeconds) },
      },
    );
  }

  const authentication = await authenticateAccount(tenant, parsed.data.email, parsed.data.password);
  if (!authentication.ok) {
    await recordLoginFailure(parsed.data.email, ip, throttleScope);
    await recordSecurityAuditEvent({
      ...tenant,
      type: "auth.login_failed",
      actorType: "system",
      targetId: emailFingerprint(parsed.data.email),
      correlationId,
      outcome: "failure",
      details: {
        tenantKey: tenant.key,
        reason: authentication.reason,
        ipKnown: ip !== "unknown" && ip !== "direct-client",
      },
    });
    if (authentication.reason === "provider_unavailable") {
      return apiError(
        "Emergency local authentication is not available for this tenant.",
        503,
        undefined,
        "PROVIDER_UNAVAILABLE",
        { correlationId, scope: tenant },
      );
    }
    return apiError("The email or password is incorrect.", 401, undefined, "AUTH_REQUIRED", {
      correlationId,
      scope: tenant,
    });
  }

  await clearLoginFailures(parsed.data.email, ip, throttleScope);
  const { user: authenticatedUser, provider } = authentication;
  const isBreakGlass = provider === "local";
  const breakGlassReason = parsed.data.breakGlassReason?.trim() ?? "";
  if (isBreakGlass && process.env.BREAK_GLASS_REQUIRE_REASON !== "false" && breakGlassReason.length < 12) {
    await recordSecurityAuditEvent({
      ...tenant,
      type: "auth.break_glass_reason_rejected",
      actorType: "system",
      targetId: emailFingerprint(parsed.data.email),
      correlationId,
      outcome: "failure",
      details: { tenantKey: tenant.key, reasonProvided: Boolean(breakGlassReason) },
    });
    return apiError(
      "Break-glass access requires an incident/emergency reason of at least 12 characters.",
      422,
      undefined,
      "VALIDATION_FAILED",
      { correlationId, scope: tenant },
    );
  }

  const directoryUser = isBreakGlass
    ? await upsertIamUser({
        ...tenant,
        id: authenticatedUser.id,
        userName: authenticatedUser.email,
        email: authenticatedUser.email,
        displayName: authenticatedUser.name,
        active: true,
        role: authenticatedUser.role,
        department: authenticatedUser.department,
        source: "local_break_glass",
        locale: authenticatedUser.locale,
        timeZone: authenticatedUser.timeZone,
        markLogin: true,
      })
    : null;
  const user = directoryUser ? iamUserToSessionUser(directoryUser) : authenticatedUser;
  const breakGlassMinutes = Math.min(60, Math.max(5, Number(process.env.BREAK_GLASS_MAX_SESSION_MINUTES || "30") || 30));
  const effectiveRememberMe = isBreakGlass ? false : parsed.data.rememberMe;
  const session = await createSessionToken(
    user,
    effectiveRememberMe,
    isBreakGlass ? "break_glass_login" : "login",
    isBreakGlass ? breakGlassMinutes * 60 : undefined,
    directoryUser?.authzVersion ?? 1,
    {
      method: isBreakGlass ? "break_glass" : "local",
      authenticatedAt: new Date().toISOString(),
      amr: ["pwd"],
      mfa: false,
      authTimeVerified: false,
    },
  );
  await recordSecurityAuditEvent({
    ...user,
    type: "auth.login",
    actorId: user.id,
    actorType: "user",
    targetId: emailFingerprint(user.email),
    correlationId,
    outcome: "success",
    details: {
      tenantKey: tenant.key,
      provider,
      rememberMe: effectiveRememberMe,
      breakGlassReason: isBreakGlass ? breakGlassReason : null,
      sessionMinutes: isBreakGlass ? breakGlassMinutes : null,
    },
  });

  const response = apiOk(
    { user, redirectTo: safeReturnTo(parsed.data.returnTo, ROLE_HOME_ROUTES[user.role]) },
    { source: "backend-core", scope: user, correlationId },
  );
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: session.token,
    httpOnly: true,
    secure: shouldUseSecureSessionCookie(),
    sameSite: "lax",
    priority: "high",
    path: "/",
    ...(session.maxAge ? { maxAge: session.maxAge } : {}),
  });
  return response;
}
