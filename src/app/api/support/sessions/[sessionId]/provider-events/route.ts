import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { stepUpDetails } from "@/lib/auth/step-up";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { hasPermission } from "@/config/rbac";
import { remoteSupportProviderEventSchema } from "@/schemas/agent-0191.schema";
import { remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { queueOperatorRemoteSupportProviderEvent } from "@/services/attended-support-provider.service";

const elevatedItActions = new Set(["renew_ip", "restart_print_spooler", "restart_windows_audio", "restart_agent"]);

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { correlationId });
  const parsed = await parseJsonBody(request, remoteSupportProviderEventSchema, { maximumBytes: 4096 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { correlationId });
  const permission = parsed.data.kind === "input" ? "support.remote.control" : "support.remote.it_action";
  const purpose = parsed.data.kind === "input" ? "remote_control" : "remote_it_action";
  const auth = await authorizeApi(permission, request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  if (auth.principalType !== "user")
    return apiError("Remote support requires an interactive user session.", 403, undefined, "ACCESS_DENIED", {
      scope: auth.scope,
      correlationId,
    });
  if (
    parsed.data.kind === "it_action" &&
    elevatedItActions.has(parsed.data.action) &&
    !hasPermission(auth.user.role, "support.remote.elevation")
  ) {
    return apiError(
      "This elevated IT action requires the remote elevation permission.",
      403,
      undefined,
      "ACCESS_DENIED",
      { scope: auth.scope, correlationId },
    );
  }
  const stepUp = stepUpDetails(auth.session, purpose);
  if (!stepUp.ok)
    return apiError(
      "Fresh MFA-backed authentication is required for remote control and typed IT actions.",
      428,
      stepUp,
      "STEP_UP_REQUIRED",
      { scope: auth.scope, correlationId },
    );
  const guard = checkAgentRateLimit(`remote-provider-operator:${auth.user.id}:${route.data.sessionId}`, {
    windowMs: 60_000,
    maximum: 700,
  });
  if (!guard.ok)
    return apiError("Remote-support provider input is temporarily rate limited.", 429, undefined, "RATE_LIMITED", {
      scope: auth.scope,
      correlationId,
    });
  try {
    return apiOk(
      await queueOperatorRemoteSupportProviderEvent({
        scope: auth.scope,
        actor: auth.user,
        actorCanUseElevation: hasPermission(auth.user.role, "support.remote.elevation"),
        sessionId: route.data.sessionId,
        correlationId,
        event: parsed.data,
      }),
      { scope: auth.scope, correlationId, source: "backend-core" },
    );
  } catch (cause) {
    return apiError(
      cause instanceof Error ? cause.message : "Remote-support provider event failed.",
      409,
      undefined,
      "STATE_CONFLICT",
      { scope: auth.scope, correlationId },
    );
  }
}
