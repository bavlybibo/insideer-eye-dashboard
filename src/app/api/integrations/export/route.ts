import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { integrationExportSchema } from "@/schemas/data-fabric.schema";
import { exportSecurityEvents } from "@/services/data-fabric";

export async function POST(request: Request) {
  const auth = await authorizeApi("integrations.manage", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, integrationExportSchema, { maximumBytes: 12_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiAccepted("SIEM event export completed.", await exportSecurityEvents(auth.scope, auth.user.id, parsed.data.connectorId, { format: parsed.data.format, since: parsed.data.since, limit: parsed.data.limit, reason: parsed.data.reason }), { scope: auth.scope, correlationId }); }
  catch (error) { return apiError(error instanceof Error ? error.message : "SIEM export failed.", 502, undefined, "EXTERNAL_SERVICE_UNAVAILABLE", { scope: auth.scope, correlationId }); }
}
