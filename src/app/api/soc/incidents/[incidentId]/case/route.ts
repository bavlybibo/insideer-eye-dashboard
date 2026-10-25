import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { incidentRouteParamsSchema } from "@/schemas/incident.schema";
import { getIncidentCaseWorkspace } from "@/services/soc/incident-case.service";

type Context = { params: Promise<{ incidentId: string }> };

export async function GET(request: Request, context: Context) {
  const auth = await authorizeApi("incidents.view", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  const route = parseRouteParams(await context.params, incidentRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const data = await getIncidentCaseWorkspace(auth.scope, route.data.incidentId);
  if (!data)
    return apiError("Incident case not found.", 404, undefined, "RESOURCE_NOT_FOUND", {
      scope: auth.scope,
      correlationId,
    });
  return apiOk(data, { scope: auth.scope, correlationId, source: "backend-core" });
}
