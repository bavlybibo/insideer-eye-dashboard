import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { agentCommandPollQuerySchema } from "@/schemas/agent-control-plane.schema";
import { listCommandsForAgent } from "@/services/agent-control-plane.service";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`commands:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 120, minimumIntervalMs: 500 });
  if (!guard.ok) return apiError("Command polling is temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId, headers: { "retry-after": String(guard.retryAfterSeconds) } });
  const url = new URL(request.url);
  const query = agentCommandPollQuerySchema.safeParse({ limit: url.searchParams.get("limit") ?? undefined, after: url.searchParams.get("after") ?? undefined });
  if (!query.success) return apiError("Command query validation failed.", 422, query.error.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try { return apiOk(await listCommandsForAgent(auth.identity, query.data), { scope: auth.identity, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
