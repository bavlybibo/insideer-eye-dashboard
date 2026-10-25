import { z } from "zod";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentApiError } from "@/lib/agents/http";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { getAgentDetail, revokeAgentCredential } from "@/services/agent-control-plane.service";

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.view", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { const detail = await getAgentDetail(auth.scope, route.data.agentId); return detail ? apiOk(detail, { scope: auth.scope, correlationId, source: "backend-core" }) : apiError("Agent not found.", 404, undefined, "AGENT_NOT_FOUND", { scope: auth.scope, correlationId }); }
  catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}

const actionSchema = z.object({ action: z.literal("revoke_credential"), reason: z.string().trim().min(10).max(2000) }).strict();

export async function POST(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.credentials.revoke", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentRouteParamsSchema); if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody(request, actionSchema); if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiOk(await revokeAgentCredential({ scope: auth.scope, agentId: route.data.agentId, actorId: auth.user.id, reason: parsed.data.reason, correlationId }), { scope: auth.scope, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.scope, correlationId }); }
}
