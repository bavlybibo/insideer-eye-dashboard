import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { networkSensorParamsSchema } from "@/schemas/network.schema";
import { getLiveNetworkSensors } from "@/services/operational-network.service";

export async function GET(request: Request, { params }: { params: Promise<{ sensorId: string }> }) {
  const auth = await authorizeApi("network.sensor.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ sensorId: string }>(await params, networkSensorParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const data = await getLiveNetworkSensors(auth.scope);
  const sensor = data.sensors.find((item) => item.id === routeParams.data.sensorId || item.agentId === routeParams.data.sensorId || item.deviceId === routeParams.data.sensorId);
  return sensor
    ? apiOk(sensor, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Network sensor not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
}
