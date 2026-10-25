import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { responseActionRouteParamsSchema } from "@/schemas/insider-risk.schema";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ actionId: string }> },
) {
  const auth = await authorizeApi("actions.prepare", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const route = parseRouteParams<{ actionId: string }>(await params, responseActionRouteParamsSchema);
  if (!route.ok) {
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  const action = await getInsiderRiskRepository().getResponseAction(
    auth.scope,
    route.data.actionId,
  );
  return action
    ? apiOk(action, {
        source: "backend-core",
        scope: auth.scope,
        correlationId: getCorrelationId(request),
      })
    : apiError("Response action not found.", 404, undefined, "RESOURCE_NOT_FOUND", {
        scope: auth.scope,
        correlationId: getCorrelationId(request),
      });
}
