import { NextResponse } from "next/server";

import { getCorrelationId } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { beginOidcLogin, oidcEnabled } from "@/lib/auth/oidc";
import { getCurrentAuthSession, shouldUseSecureSessionCookie } from "@/lib/auth/session";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";
import type { StepUpPurpose } from "@/types/auth";

export const OIDC_STATE_COOKIE = "insideer_eye_oidc_state";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  let tenant;
  try {
    tenant = resolveTenantAuthContext(request.headers);
  } catch {
    return apiError("This application hostname is not mapped to an authentication tenant.", 421, undefined, "ACCESS_DENIED", { correlationId });
  }
  if (!oidcEnabled(tenant)) {
    return apiError("Enterprise SSO is not configured for this tenant.", 503, undefined, "PROVIDER_UNAVAILABLE", {
      correlationId,
      scope: tenant,
    });
  }
  try {
    const url = new URL(request.url);
    const requestedStepUp = url.searchParams.get("stepUp");
    const stepUpPurpose = (["remote_control", "remote_elevation", "remote_it_action"] as const).includes(requestedStepUp as StepUpPurpose)
      ? requestedStepUp as StepUpPurpose
      : undefined;
    const current = stepUpPurpose ? await getCurrentAuthSession() : null;
    if (stepUpPurpose && (!current || current.user.tenantId !== tenant.tenantId || current.user.organizationId !== tenant.organizationId)) {
      return apiError("Step-up authentication requires the current tenant user session.", 401, undefined, "AUTH_REQUIRED", { correlationId, scope: tenant });
    }
    const rememberMe = stepUpPurpose ? false : url.searchParams.get("rememberMe") !== "false";
    const started = await beginOidcLogin(tenant, {
      rememberMe,
      returnTo: url.searchParams.get("returnTo") ?? "/",
      stepUpPurpose,
      stepUpUserId: current?.user.id,
    });
    const response = NextResponse.redirect(started.url);
    response.cookies.set({
      name: OIDC_STATE_COOKIE,
      value: started.state,
      httpOnly: true,
      secure: shouldUseSecureSessionCookie(),
      sameSite: "lax",
      path: "/api/auth/oidc",
      maxAge: 600,
    });
    return response;
  } catch (error) {
    return apiError(
      "Enterprise SSO could not be started.",
      503,
      { reason: error instanceof Error ? error.message : "unknown" },
      "PROVIDER_UNAVAILABLE",
      { correlationId, scope: tenant },
    );
  }
}
