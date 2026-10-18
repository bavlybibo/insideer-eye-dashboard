import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { OIDC_STATE_COOKIE } from "@/app/api/auth/oidc/start/route";
import { getCorrelationId } from "@/lib/api/request";
import { completeOidcLogin } from "@/lib/auth/oidc";
import { createSessionToken, getCurrentSessionToken, revokeSessionToken, SESSION_COOKIE_NAME, shouldUseSecureSessionCookie } from "@/lib/auth/session";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";
import { constantTimeEqualText } from "@/lib/security/constant-time";
import { logEvent } from "@/lib/observability";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";

function loginError(request: Request, code: string) {
  const target = new URL("/login", request.url);
  target.searchParams.set("ssoError", code);
  return NextResponse.redirect(target);
}

function sameScope(
  left: { tenantId: string; organizationId: string; environmentId: string },
  right: { tenantId: string; organizationId: string; environmentId: string },
) {
  return left.tenantId === right.tenantId
    && left.organizationId === right.organizationId
    && left.environmentId === right.environmentId;
}

export async function GET(request: Request) {
  let requestTenant;
  try {
    requestTenant = resolveTenantAuthContext(request.headers);
  } catch {
    return new Response("OIDC callback hostname is not configured.", { status: 421 });
  }

  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const providerError = url.searchParams.get("error");
  const correlationId = getCorrelationId(request);
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OIDC_STATE_COOKIE)?.value;
  if (providerError || !state || !code || !expectedState || !constantTimeEqualText(state, expectedState)) {
    return loginError(request, "invalid_callback");
  }
  try {
    const completed = await completeOidcLogin({ state, code });
    if (!sameScope(requestTenant, completed.user)) {
      return loginError(request, "invalid_callback");
    }
    const previousToken = await getCurrentSessionToken();
    const session = await createSessionToken(
      completed.user,
      completed.rememberMe,
      completed.assurance.stepUpPurpose ? `oidc_step_up:${completed.assurance.stepUpPurpose}` : "oidc_login",
      undefined,
      completed.authzVersion,
      completed.assurance,
    );
    if (previousToken) await revokeSessionToken(previousToken);
    await recordSecurityAuditEvent({
      ...completed.user,
      type: "auth.oidc_login",
      actorId: completed.user.id,
      actorType: "user",
      targetId: completed.user.id,
      correlationId,
      outcome: "success",
      details: {
        provider: "oidc", tenantKey: requestTenant.key, mfa: completed.assurance.mfa,
        stepUpPurpose: completed.assurance.stepUpPurpose ?? null,
      },
    });
    const target = new URL(completed.returnTo, completed.publicOrigin || requestTenant.publicOrigin || url.origin);
    const response = NextResponse.redirect(target);
    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: session.token,
      httpOnly: true,
      secure: shouldUseSecureSessionCookie(),
      sameSite: "lax",
      path: "/",
      ...(session.maxAge ? { maxAge: session.maxAge } : {}),
    });
    response.cookies.set({
      name: OIDC_STATE_COOKIE,
      value: "",
      httpOnly: true,
      secure: shouldUseSecureSessionCookie(),
      sameSite: "lax",
      path: "/api/auth/oidc",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    logEvent("error", "auth.oidc_callback_failed", { correlationId, error });
    return loginError(request, "sso_failed");
  }
}
