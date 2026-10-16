import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { genericInboundBatchSchema } from "@/schemas/data-fabric.schema";
import { authenticateIntegrationConnector, ingestIntegrationEvents } from "@/services/data-fabric";

export async function POST(request: Request, context: { params: Promise<{ connectorId: string }> }) {
  const correlationId = getCorrelationId(request); const { connectorId } = await context.params;
  const auth = await authenticateIntegrationConnector(request, connectorId);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, "AUTH_REQUIRED", { correlationId });
  const parsed = await parseJsonBody(request, genericInboundBatchSchema, { maximumBytes: 2_000_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  try { return apiAccepted("Canonical integration events accepted.", await ingestIntegrationEvents(auth.scope, connectorId, parsed.data.events, { source: auth.connector.kind, count: parsed.data.events.length }), { scope: auth.scope, correlationId }); }
  catch (error) { return apiError(error instanceof Error ? error.message : "Integration ingestion failed.", 400, undefined, "VALIDATION_FAILED", { scope: auth.scope, correlationId }); }
}
