import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { stepUpDetails } from "@/lib/auth/step-up";
import { operatorRemoteSupportActionSchema, remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { operatorRemoteSupportAction } from "@/services/attended-support.service";
import type { Permission, StepUpPurpose } from "@/types/auth";

const authorizationByAction: Record<"request_control" | "request_elevation" | "end", { permission: Permission; stepUp?: StepUpPurpose }> = {
  request_control: { permission: "support.remote.control", stepUp: "remote_control" },
  request_elevation: { permission: "support.remote.elevation", stepUp: "remote_elevation" },
  end: { permission: "support.remote.end" },
};

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { correlationId });
  const parsed = await parseJsonBody(request, operatorRemoteSupportActionSchema, { maximumBytes: 4096 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { correlationId });
  const requirement = authorizationByAction[parsed.data.action];
  const auth = await authorizeApi(requirement.permission, request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  if (auth.principalType !== "user") return apiError("Remote support requires an interactive user session.", 403, undefined, "ACCESS_DENIED", { scope: auth.scope, correlationId });
  if (requirement.stepUp) {
    const details = stepUpDetails(auth.session, requirement.stepUp);
    if (!details.ok) return apiError("Fresh MFA-backed authentication is required for this remote-support action.", 428, details, "STEP_UP_REQUIRED", { scope: auth.scope, correlationId });
  }
  try {
    return apiOk(await operatorRemoteSupportAction(auth.scope, auth.user, route.data.sessionId, parsed.data.action, parsed.data.reason, correlationId), { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) {
    return apiError(cause instanceof Error ? cause.message : "Remote-support action failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId });
  }
}
