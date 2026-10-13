import { getCorrelationId, getRequestId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { agentHeartbeatSchema } from "@/schemas/agent-control-plane.schema";
import { controlPlaneHeartbeatReceiptSchema } from "@/schemas/connected-experience.schema";
import { processAgentHeartbeat } from "@/services/agent-control-plane.service";
import type { AgentHeartbeatInput } from "@/types/agent-control-plane";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const requestId = getRequestId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId, requestId);
  const config = getAgentControlPlaneConfig();
  const guard = checkAgentRateLimit(`heartbeat:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 120, minimumIntervalMs: Math.max(500, config.heartbeatIntervalSeconds * 250) });
  if (!guard.ok) return apiError("Heartbeat frequency exceeded the configured guard.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId, requestId, headers: { "retry-after": String(guard.retryAfterSeconds) } });
  const parsed = await parseJsonBody<AgentHeartbeatInput>(request, agentHeartbeatSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId, requestId });
  try {
    const response = await processAgentHeartbeat(auth.identity, parsed.data, correlationId);
    controlPlaneHeartbeatReceiptSchema.parse(response.receipt);
    return apiOk(response, { scope: auth.identity, correlationId, requestId, source: "backend-core", headers: { "x-heartbeat-receipt": "authority-bound-v2" } });
  } catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId, requestId }); }
}
