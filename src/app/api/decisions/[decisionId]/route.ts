import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { decisionRouteParamsSchema } from "@/schemas/decision.schema";
import { listOperationalAlerts } from "@/services/operational-alert.service";

export async function GET(request: Request, { params }: { params: Promise<{ decisionId: string }> }) {
  const auth = await authorizeApi("dashboard.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const routeParams = parseRouteParams<{ decisionId: string }>(await params, decisionRouteParamsSchema);
  if (!routeParams.ok) return apiError(routeParams.message, 422, routeParams.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const alerts = await listOperationalAlerts(auth.scope);
  const alert = alerts.alerts.find((item) => item.fingerprint === routeParams.data.decisionId);
  if (!alert) return apiError("Decision evidence not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
  return apiOk({
    id: alert.fingerprint,
    version: 1,
    title: alert.title,
    summary: alert.summary,
    severity: alert.severity,
    status: alert.status,
    owner: alert.ownerId,
    note: alert.note,
    userId: alert.userId,
    deviceId: alert.deviceId,
    processName: alert.processName,
    destination: alert.destination,
    eventIds: alert.eventIds,
    occurrenceCount: alert.occurrenceCount,
    firstObservedAt: alert.firstObservedAt,
    lastObservedAt: alert.lastObservedAt,
    incidentId: alert.incidentId,
    href: `/alerts/${encodeURIComponent(alert.fingerprint)}`,
    truthState: "operational_alert",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
