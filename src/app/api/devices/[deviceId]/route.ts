import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { deviceRouteParamsSchema } from "@/schemas/device.schema";
import { getDeviceById } from "@/services/device.service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ deviceId: string }> },
) {
  const auth = await authorizeApi("devices.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ deviceId: string }>(await params, deviceRouteParamsSchema);
  if (!routeParams.ok) {
    return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  }
  const { deviceId } = routeParams.data;
  const device = await getDeviceById(deviceId, auth.scope);
  return device
    ? apiOk(device, { scope: auth.scope, correlationId: getCorrelationId(request) })
    : apiError("Device not found.", 404, undefined, "RESOURCE_NOT_FOUND", {
        scope: auth.scope,
        correlationId: getCorrelationId(request),
      });
}
