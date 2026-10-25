import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { exposureSyncSchema } from "@/schemas/soc.schema";
import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { refreshAgentExposure } from "@/services/agent-exposure.service";

export async function POST(request: Request) {
  const auth = await authorizeApi("exposure.sync", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, exposureSyncSchema, { maximumBytes: 4_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const agents = parsed.data.agentId
      ? [await getAgentControlPlaneRepository().getAgent(auth.scope, parsed.data.agentId)].filter(Boolean)
      : await getAgentControlPlaneRepository().listAgents(auth.scope, 25);
    const results = [];
    for (const agent of agents) {
      if (!agent) continue;
      try {
        const assessment = await refreshAgentExposure(auth.scope, agent.id, parsed.data.forceRefresh);
        results.push({ agentId: agent.id, state: "completed", findings: assessment.findings.length, provider: assessment.provider });
      } catch (error) {
        results.push({ agentId: agent.id, state: "failed", error: error instanceof Error ? error.message : "Provider failed." });
      }
    }
    return apiAccepted("Exposure provider synchronization completed with per-Agent results.", results, { scope: auth.scope, correlationId });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Exposure synchronization failed.", 503, undefined, "EXTERNAL_SERVICE_UNAVAILABLE", { scope: auth.scope, correlationId });
  }
}
