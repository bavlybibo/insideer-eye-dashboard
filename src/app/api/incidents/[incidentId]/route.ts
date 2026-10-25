import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { incidentRouteParamsSchema } from "@/schemas/incident.schema";
import { getIncidentById } from "@/services/incident.service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ incidentId: string }> },
) {
  const auth = await authorizeApi("incidents.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ incidentId: string }>(await params, incidentRouteParamsSchema);
  if (!routeParams.ok) {
    return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  const { incidentId } = routeParams.data;
  const incident = await getIncidentById(incidentId, auth.scope);
  return incident
    ? apiOk(incident, { scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Incident not found.", 404, undefined, "RESOURCE_NOT_FOUND", {
        scope: auth.scope,
        correlationId: getCorrelationId(request),
      });
}
