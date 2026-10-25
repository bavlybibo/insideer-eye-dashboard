import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { serviceManagementDeliverySchema } from "@/schemas/data-fabric.schema";
import { deliverServiceManagementRecord } from "@/services/data-fabric";

export async function POST(request: Request, context: { params: Promise<{ connectorId: string }> }) {
  const auth = await authorizeApi("integrations.manage", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, serviceManagementDeliverySchema, { maximumBytes: 32_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const { connectorId } = await context.params;
  try { return apiAccepted("Service-management record delivered.", await deliverServiceManagementRecord(auth.scope, auth.user.id, connectorId, parsed.data), { scope: auth.scope, correlationId }); }
  catch (error) { return apiError(error instanceof Error ? error.message : "Service-management delivery failed.", 502, undefined, "EXTERNAL_SERVICE_UNAVAILABLE", { scope: auth.scope, correlationId }); }
}
