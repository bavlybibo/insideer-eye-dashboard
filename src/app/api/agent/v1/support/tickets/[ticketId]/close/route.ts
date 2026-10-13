import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { supportTicketRouteParamsSchema } from "@/schemas/support.schema";
import { closeEmployeeSupportTicket } from "@/services/support.service";

export async function POST(request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams(await params, supportTicketRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  const guard = checkAgentRateLimit(`support-close:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 30 });
  if (!guard.ok) return apiError("Support ticket close is temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId });
  try { return apiOk(await closeEmployeeSupportTicket(auth.identity, route.data.ticketId, correlationId), { scope: auth.identity, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
