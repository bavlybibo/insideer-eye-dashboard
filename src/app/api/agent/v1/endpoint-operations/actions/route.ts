import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { getPendingEndpointOperationsActions } from "@/services/agent-0191.service";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`endpoint-operations-actions:${auth.identity.agentId}`, {
    windowMs: 60_000,
    maximum: 120,
    minimumIntervalMs: 250,
  });
  if (!guard.ok)
    return apiError("Endpoint-operations action polling is temporarily rate limited.", 429, undefined, "RATE_LIMITED", {
      scope: auth.identity,
      correlationId,
    });
  try {
    return apiOk(await getPendingEndpointOperationsActions(auth.identity), {
      scope: auth.identity,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
