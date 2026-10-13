import { authorizeApi } from "@/lib/api/auth";
import { repositoryErrorResponse } from "@/lib/api/domain-error";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { incidentCaseActionSchema } from "@/schemas/incident-case.schema";
import { incidentRouteParamsSchema } from "@/schemas/incident.schema";
import { executeIncidentCaseAction } from "@/services/soc/incident-case.service";
import type { IncidentCaseActionRequest } from "@/types/incident-case";

type Context = { params: Promise<{ incidentId: string }> };

export async function POST(request: Request, context: Context) {
  const auth = await authorizeApi("incidents.manage", request);
  const correlationId = getCorrelationId(request);
  if (!auth.ok)
    return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", {
      correlationId,
    });
  const route = parseRouteParams(await context.params, incidentRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const parsed = await parseJsonBody<IncidentCaseActionRequest>(request, incidentCaseActionSchema);
  if (!parsed.ok)
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try {
    const result = await executeIncidentCaseAction(auth.scope, route.data.incidentId, parsed.data, auth.user);
    return apiAccepted(`Incident case operation accepted: ${parsed.data.action.replaceAll("-", " ")}.`, result, {
      scope: auth.scope,
      correlationId,
      source: "backend-core",
    });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId, source: "backend-core" });
  }
}
