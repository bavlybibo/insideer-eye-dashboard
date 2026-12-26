import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { agentEventBatchSchema } from "@/schemas/agent-control-plane.schema";
import { ingestAgentEventBatch } from "@/services/agent-control-plane.service";
import type { AgentEventBatchInput } from "@/types/agent-control-plane";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const config = getAgentControlPlaneConfig();
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > config.eventBatchMaximumBytes) return apiError("Agent event batch exceeds the configured body limit.", 413, undefined, "BATCH_LIMIT_EXCEEDED", { scope: auth.identity, correlationId });
  const guard = checkAgentRateLimit(`events:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 120 });
  if (!guard.ok) return apiError("Event ingestion is temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId, headers: { "retry-after": String(guard.retryAfterSeconds) } });
  const parsed = await parseJsonBody<AgentEventBatchInput>(request, agentEventBatchSchema, { maximumBytes: config.eventBatchMaximumBytes });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  if (process.env.AGENT_PILOT_ROSTER !== undefined && parsed.data.events.some((event) =>
    !event || typeof event !== "object" || !("eventType" in event) || event.eventType !== "agent_heartbeat"
    || ["userId", "process", "file", "destination", "usb", "behavior"].some((key) => Object.hasOwn(event, key)))) {
    return apiError("Only service health samples are permitted.", 403, undefined, "ACCESS_DENIED", { correlationId });
  }
  try { return apiOk(await ingestAgentEventBatch(auth.identity, parsed.data), { scope: auth.identity, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
