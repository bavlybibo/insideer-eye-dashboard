import { apiDeprecationHeaders, apiLifecycle } from "@/config/api-lifecycle";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentEnrollmentRequestSchemaV2 } from "@/schemas/agent-management.schema";
import { createAgentEnrollment, getAgentWorkspace } from "@/services/agent-control-plane.service";
import type { AgentEnrollmentRequest } from "@/types/agent-management";

export async function GET(request: Request) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  try { return apiOk(await getAgentWorkspace(auth.scope), { scope: auth.scope, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}

/** Backward-compatible alias for POST /api/agents/enrollments. */
export async function POST(request: Request) {
  const auth = await authorizeApi("agents.enroll", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<AgentEnrollmentRequest>(request, agentEnrollmentRequestSchemaV2);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const contract = await createAgentEnrollment({ scope: auth.scope, actor: auth.user, request: parsed.data, correlationId });
    return apiAccepted("One-time Agent enrollment contract created. No endpoint action has executed.", contract, { scope: auth.scope, correlationId, source: "backend-core", headers: apiDeprecationHeaders(apiLifecycle.agentEnrollmentAlias) });
  } catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}
