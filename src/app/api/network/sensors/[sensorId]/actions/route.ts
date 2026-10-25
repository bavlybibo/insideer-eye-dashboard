import { apiDeprecationHeaders, apiLifecycle } from "@/config/api-lifecycle";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { networkSensorParamsSchema } from "@/schemas/network.schema";

export async function POST(request: Request, { params }: { params: Promise<{ sensorId: string }> }) {
  const auth = await authorizeApi("network.sensor.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ sensorId: string }>(await params, networkSensorParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  return apiError(
    "Network attribution is an Agent capability and cannot be reconfigured through the legacy network-sensor API.",
    409,
    { sensorId: routeParams.data.sensorId, supportedControl: "Agent policy refresh", executed: false },
    "PROVIDER_UNAVAILABLE",
    { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request), headers: apiDeprecationHeaders(apiLifecycle.networkSensorAction) },
  );
}
