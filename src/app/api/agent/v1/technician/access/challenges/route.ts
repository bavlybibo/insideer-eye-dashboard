import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { technicianAccessChallengeSchema } from "@/schemas/agent-0191.schema";
import { createTechnicianChallenge } from "@/services/agent-0191.service";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const parsed = await parseJsonBody(request, technicianAccessChallengeSchema, { maximumBytes: 16_000 });
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try {
    return apiOk(await createTechnicianChallenge(auth.identity, parsed.data, correlationId), {
      scope: auth.identity,
      correlationId,
      source: "backend-core",
    });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
