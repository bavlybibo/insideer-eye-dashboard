import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { agentRouteParamsSchema } from "@/schemas/agent-control-plane.schema";
import { getAgentP0Readiness } from "@/services/agent-p0-readiness.service";

export async function GET(request: Request, { params }: { params: Promise<{ agentId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) {
    return apiError(
      auth.message,
      auth.status,
      undefined,
      auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED",
      { correlationId },
    );
  }
  const route = parseRouteParams(await params, agentRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId,
    });
  }
  const readiness = await getAgentP0Readiness(auth.scope, route.data.agentId);
  return readiness
    ? apiOk(readiness, { scope: auth.scope, correlationId, source: "backend-core" })
    : apiError("Agent not found.", 404, undefined, "AGENT_NOT_FOUND", {
        scope: auth.scope,
        correlationId,
      });
}
