import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { getAgentExposureSummary } from "@/services/agent-exposure.service";

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  return apiOk(await getAgentExposureSummary(auth.scope, route.data.agentId), { scope: auth.scope, correlationId, source: "backend-core" });
}
