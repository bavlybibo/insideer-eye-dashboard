import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { integrationUpdateSchema } from "@/schemas/data-fabric.schema";
import { getIntegrationConnector, updateIntegrationConnector } from "@/services/data-fabric";

export async function GET(request: Request, context: { params: Promise<{ connectorId: string }> }) {
  const auth = await authorizeApi("integrations.view", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const { connectorId } = await context.params; const connector = await getIntegrationConnector(auth.scope, connectorId);
  return connector ? apiOk(connector, { scope: auth.scope, correlationId }) : apiError("Integration connector was not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId });
}

export async function PATCH(request: Request, context: { params: Promise<{ connectorId: string }> }) {
  const auth = await authorizeApi("integrations.manage", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, integrationUpdateSchema, { maximumBytes: 48_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const { connectorId } = await context.params; const reason = request.headers.get("x-change-reason")?.trim() || "Connector configuration updated.";
  try { return apiAccepted("Integration connector updated.", await updateIntegrationConnector(auth.scope, auth.user.id, connectorId, parsed.data, reason), { scope: auth.scope, correlationId }); }
  catch (error) { return apiError(error instanceof Error ? error.message : "Connector update failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId }); }
}
