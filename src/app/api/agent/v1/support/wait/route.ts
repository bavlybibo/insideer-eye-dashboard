import { getCorrelationId, getRequestId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import {
  loadAgentSupportSnapshot,
  waitForAgentSupportDelta,
  waitForLegacyAgentSupport,
} from "@/services/agent-support-sync.service";

export const dynamic = "force-dynamic";
export const maxDuration = 65;

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  const requestId = getRequestId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId, requestId);
  const guard = checkAgentRateLimit(`support-wait:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 90 });
  if (!guard.ok) return apiError("Support wait is temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId, requestId, headers: { "retry-after": String(guard.retryAfterSeconds) } });
  const url = new URL(request.url);
  const cursor = url.searchParams.get("cursor") ?? "0";
  const snapshot = url.searchParams.get("snapshot") === "1";
  const rawTimeout = Number(url.searchParams.get("timeoutSeconds") ?? "30");
  const timeoutSeconds = Number.isFinite(rawTimeout) ? Math.min(55, Math.max(5, Math.trunc(rawTimeout))) : 30;
  const requestedTransport = request.headers.get("x-realtime-transport")?.trim().toLowerCase();
  try {
    if (requestedTransport === "support-delta-v2" && !snapshot) {
      const delta = await waitForAgentSupportDelta(auth.identity, cursor, timeoutSeconds, correlationId);
      return apiOk(delta, { scope: auth.identity, correlationId, requestId, source: "backend-core", headers: { "x-realtime-transport": "support-delta-v2" } });
    }
    const data = snapshot
      ? await loadAgentSupportSnapshot(auth.identity, auth.identity.agentId)
      : await waitForLegacyAgentSupport(auth.identity, cursor, timeoutSeconds);
    return apiOk(data, { scope: auth.identity, correlationId, requestId, source: "backend-core", headers: { "x-realtime-transport": "support-wait-v1" } });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId, requestId });
  }
}
