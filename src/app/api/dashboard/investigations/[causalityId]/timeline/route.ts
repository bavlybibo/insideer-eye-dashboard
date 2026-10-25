import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { causalityRouteParamsSchema } from "@/schemas/agent-exposure.schema";
import { getInvestigationTimeline } from "@/services/agent-hunting.service";

export async function GET(request: Request, { params }: { params: Promise<{ causalityId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const route = parseRouteParams(await params, causalityRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  return apiOk(await getInvestigationTimeline(auth.scope, route.data.causalityId), { scope: auth.scope, correlationId, source: "backend-core" });
}
