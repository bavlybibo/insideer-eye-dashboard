import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { remoteSupportActionSchema, remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { employeeRemoteSupportAction } from "@/services/attended-support-agent.service";

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  const guard = checkAgentRateLimit(`remote-support-action:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 90 });
  if (!guard.ok) return apiError("Remote-support employee actions are temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId });
  const parsed = await parseJsonBody(request, remoteSupportActionSchema, { maximumBytes: 4096 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try { return apiOk(await employeeRemoteSupportAction(auth.identity, route.data.sessionId, parsed.data.action, parsed.data.accessLevel, parsed.data.observedAt, correlationId), { scope: auth.identity, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
