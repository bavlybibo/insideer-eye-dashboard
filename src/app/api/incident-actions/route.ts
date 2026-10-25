import { authorizeApi } from "@/lib/api/auth";
import { repositoryErrorResponse } from "@/lib/api/domain-error";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { incidentActionRequestSchema } from "@/schemas/incident.schema";
import { executeIncidentAction } from "@/services/incident-lifecycle.service";
import type { IncidentActionRequest } from "@/types/incident";

export async function POST(request: Request) {
  const auth = await authorizeApi("incidents.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody<IncidentActionRequest>(request, incidentActionRequestSchema);
  if (!parsed.ok) {
    return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  try {
    const result = await executeIncidentAction({ request, payload: parsed.data, actor: auth.user, scope: auth.scope });
    const message = parsed.data.action === "collect-evidence"
      ? `Evidence snapshot command queued for incident ${parsed.data.incidentId}.`
      : `Incident ${parsed.data.incidentId} updated: ${parsed.data.action.replaceAll("-", " ")}.`;
    return apiAccepted(message, result, { scope: auth.scope, correlationId: getCorrelationId(request), source: "backend-core" });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}
