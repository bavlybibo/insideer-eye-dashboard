import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { endpointOperationsReportSchema } from "@/schemas/agent-0191.schema";
import { ingestEndpointOperationsReport } from "@/services/agent-0191.service";
import type { EndpointOperationsView } from "@/types/agent-control-plane";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`endpoint-operations-report:${auth.identity.agentId}`, {
    windowMs: 60_000,
    maximum: 12,
  });
  if (!guard.ok)
    return apiError("Endpoint-operations reporting is temporarily rate limited.", 429, undefined, "RATE_LIMITED", {
      scope: auth.identity,
      correlationId,
    });
  const parsed = await parseJsonBody<EndpointOperationsView>(request, endpointOperationsReportSchema, {
    maximumBytes: 256_000,
  });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try {
    return apiOk(await ingestEndpointOperationsReport(auth.identity, parsed.data, correlationId), {
      scope: auth.identity,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
