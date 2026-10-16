import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentEnrollmentActionRequestSchema, agentEnrollmentParamsSchema } from "@/schemas/agent-management.schema";
import { cancelAgentEnrollment, getAgentEnrollment } from "@/services/agent-control-plane.service";
import type { AgentEnrollmentActionRequest } from "@/types/agent-management";

export async function POST(request: Request, { params }: { params: Promise<{ enrollmentId: string }> }) {
  const auth = await authorizeApi("agents.enroll", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentEnrollmentParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody<AgentEnrollmentActionRequest>(request, agentEnrollmentActionRequestSchema);
  if (!parsed.ok || parsed.data.enrollmentId !== route.data.enrollmentId) return apiError(parsed.ok ? "Enrollment ID does not match the route." : parsed.message, 422, parsed.ok ? undefined : parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    if (parsed.data.action === "check_status") {
      const record = await getAgentEnrollment(auth.scope, route.data.enrollmentId);
      return record ? apiOk(record, { scope: auth.scope, correlationId, source: "backend-core" }) : apiError("Enrollment record not found.", 404, undefined, "ENROLLMENT_NOT_FOUND", { scope: auth.scope, correlationId });
    }
    if (parsed.data.action === "regenerate_contract") return apiError("Enrollment tokens cannot be regenerated. Create a new enrollment contract.", 409, undefined, "ENROLLMENT_ALREADY_USED", { scope: auth.scope, correlationId });
    const record = await cancelAgentEnrollment({ scope: auth.scope, enrollmentId: route.data.enrollmentId, actorId: auth.user.id, reason: parsed.data.reason, correlationId });
    return apiAccepted("Enrollment cancelled. No Agent credential was issued.", record, { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}
