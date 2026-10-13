import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { networkConnectionParamsSchema } from "@/schemas/network.schema";
import { getLiveNetwork } from "@/services/operational-views.service";

export async function GET(request: Request, { params }: { params: Promise<{ connectionId: string }> }) {
  const auth = await authorizeApi("network.connection.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ connectionId: string }>(await params, networkConnectionParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const network = await getLiveNetwork(auth.scope);
  const connection = network.paths.find((path) => path.id === routeParams.data.connectionId);
  return connection
    ? apiOk(connection, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Network connection not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
}
