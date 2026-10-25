import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentEnrollmentParamsSchema } from "@/schemas/agent-management.schema";
import { getAgentEnrollment } from "@/services/agent-control-plane.service";

export async function GET(request: Request, { params }: { params: Promise<{ enrollmentId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentEnrollmentParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const record = await getAgentEnrollment(auth.scope, route.data.enrollmentId);
    return record ? apiOk(record, { scope: auth.scope, correlationId, source: "backend-core" }) : apiError("Enrollment record not found.", 404, undefined, "ENROLLMENT_NOT_FOUND", { scope: auth.scope, correlationId });
  } catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}
