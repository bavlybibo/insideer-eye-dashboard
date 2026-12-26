import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { extractTrustedMtlsPeer } from "@/lib/agents/device-identity-core";
import { trustedProxyHeaders } from "@/lib/security/trusted-proxy";
import { agentApiError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { trustedClientAddress } from "@/lib/security/client-address";
import { agentEnrollmentExchangeSchema } from "@/schemas/agent-control-plane.schema";
import { exchangeAgentEnrollment } from "@/services/agent-control-plane.service";
import type { AgentEnrollmentExchangeInput } from "@/types/agent-control-plane";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const guard = checkAgentRateLimit(`enroll:${trustedClientAddress(request)}`, { windowMs: 60_000, maximum: 10 });
  if (!guard.ok) return apiError("Enrollment attempts are temporarily rate limited.", 429, undefined, "RATE_LIMITED", { correlationId, headers: { "retry-after": String(guard.retryAfterSeconds) } });
  const parsed = await parseJsonBody<AgentEnrollmentExchangeInput>(request, agentEnrollmentExchangeSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { correlationId });
  try {
    const result = await exchangeAgentEnrollment(parsed.data, correlationId, extractTrustedMtlsPeer(request.headers, trustedProxyHeaders(request.headers)));
    return apiOk(result, { correlationId, source: "backend-core", headers: { "x-agent-contract-version": "agent-control-v1", "cache-control": "no-store" } });
  } catch (cause) {
    return agentApiError(cause, { correlationId });
  }
}
