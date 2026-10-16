import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseListQuery } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentEnrollmentRequestSchemaV2 } from "@/schemas/agent-management.schema";
import { createAgentEnrollment, listAgentEnrollments } from "@/services/agent-control-plane.service";
import type { AgentEnrollmentRequest } from "@/types/agent-management";

export async function GET(request: Request) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const rows = await listAgentEnrollments(auth.scope, query.data.pageSize ?? 100);
    return apiOk(rows, { scope: auth.scope, correlationId, source: "backend-core", pagination: { page: query.data.page ?? 1, pageSize: query.data.pageSize ?? 100, total: rows.length } });
  } catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}

export async function POST(request: Request) {
  const auth = await authorizeApi("agents.enroll", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody<AgentEnrollmentRequest>(request, agentEnrollmentRequestSchemaV2);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const contract = await createAgentEnrollment({ scope: auth.scope, actor: auth.user, request: parsed.data, correlationId });
    return apiAccepted("One-time Agent enrollment contract created. Store the token securely; it will not be returned again.", contract, { scope: auth.scope, correlationId, source: "backend-core" });
  } catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}
