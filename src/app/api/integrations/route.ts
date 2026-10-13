import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { integrationCreateSchema } from "@/schemas/data-fabric.schema";
import { createIntegrationConnector, getIntegrationWorkspace } from "@/services/data-fabric";

export async function GET(request: Request) {
  const auth = await authorizeApi("integrations.view", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  return apiOk(await getIntegrationWorkspace(auth.scope), { scope: auth.scope, correlationId });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("integrations.manage", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, integrationCreateSchema, { maximumBytes: 48_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiAccepted("Integration connector created.", await createIntegrationConnector(auth.scope, auth.user.id, parsed.data), { scope: auth.scope, correlationId }); }
  catch (error) { return apiError(error instanceof Error ? error.message : "Connector creation failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId }); }
}
