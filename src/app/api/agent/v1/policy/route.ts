import { getCorrelationId } from "@/lib/api/request";
import { apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { getAgentPolicy } from "@/services/agent-control-plane.service";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  try {
    const policy = await getAgentPolicy(auth.identity);
    if (request.headers.get("if-none-match") === policy.etag) return new Response(null, { status: 304, headers: { ETag: policy.etag, "cache-control": "private, no-cache" } });
    return apiOk(policy, { scope: auth.identity, correlationId, source: "backend-core", headers: { ETag: policy.etag } });
  } catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
