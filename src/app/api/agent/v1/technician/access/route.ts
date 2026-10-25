import { getCorrelationId } from "@/lib/api/request";
import { apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { getTechnicianAccess } from "@/services/agent-0191.service";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  try {
    return apiOk(await getTechnicianAccess(auth.identity), {
      scope: auth.identity,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
