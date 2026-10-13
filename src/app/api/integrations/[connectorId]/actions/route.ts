import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiAccepted, apiError } from "@/lib/api/response";
import { integrationActionSchema } from "@/schemas/data-fabric.schema";
import { getIntegrationConnector, resolveConnectorReadiness, rotateWebhookToken, setIntegrationState, syncIntegrationConnector } from "@/services/data-fabric";

export async function POST(request: Request, context: { params: Promise<{ connectorId: string }> }) {
  const auth = await authorizeApi("integrations.manage", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const parsed = await parseJsonBody(request, integrationActionSchema, { maximumBytes: 12_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const { connectorId } = await context.params;
  try {
    if (parsed.data.action === "rotate_webhook_token") return apiAccepted("Webhook token digest rotated.", await rotateWebhookToken(auth.scope, auth.user.id, connectorId, parsed.data.expectedVersion, parsed.data.webhookToken, parsed.data.reason), { scope: auth.scope, correlationId });
    if (parsed.data.action === "enable" || parsed.data.action === "disable") return apiAccepted(`Connector ${parsed.data.action}d.`, await setIntegrationState(auth.scope, auth.user.id, connectorId, parsed.data.expectedVersion, parsed.data.action === "enable", parsed.data.reason), { scope: auth.scope, correlationId });
    const connector = await getIntegrationConnector(auth.scope, connectorId); if (!connector) throw new Error("Integration connector was not found.");
    if (connector.version !== parsed.data.expectedVersion) throw new Error("VERSION_CONFLICT: refresh the connector before running an action.");
    if (parsed.data.action === "test") return apiAccepted("Connector configuration passed readiness validation; no external record was created.", resolveConnectorReadiness(connector), { scope: auth.scope, correlationId });
    return apiAccepted("Connector synchronization completed.", await syncIntegrationConnector(auth.scope, connectorId, correlationId, auth.user.id, parsed.data.reason), { scope: auth.scope, correlationId });
  } catch (error) { return apiError(error instanceof Error ? error.message : "Connector action failed.", 409, undefined, "STATE_CONFLICT", { scope: auth.scope, correlationId }); }
}
