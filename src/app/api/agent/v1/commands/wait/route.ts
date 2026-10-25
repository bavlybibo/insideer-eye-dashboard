import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { agentCommandWaitQuerySchema } from "@/schemas/agent-control-plane.schema";
import { listCommandsForAgent } from "@/services/agent-control-plane.service";

export const dynamic = "force-dynamic";
export const maxDuration = 65;

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`command-wait:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 90 });
  if (!guard.ok) return apiError("Realtime command wait is temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId, headers: { "retry-after": String(guard.retryAfterSeconds) } });

  const url = new URL(request.url);
  const parsed = agentCommandWaitQuerySchema.safeParse({
    timeoutSeconds: url.searchParams.get("timeoutSeconds") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) return apiError("Command wait query validation failed.", 422, parsed.error.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });

  const deadline = Date.now() + parsed.data.timeoutSeconds * 1_000;
  try {
    while (Date.now() < deadline && !request.signal.aborted) {
      const result = await listCommandsForAgent(auth.identity, { limit: parsed.data.limit });
      if (result.commands.length) return apiOk(result, { scope: auth.identity, correlationId, source: "backend-core" });
      await sleep(750);
    }
    return apiOk({ commands: [], serverTime: new Date().toISOString(), pollIntervalSeconds: 1 }, { scope: auth.identity, correlationId, source: "backend-core" });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
