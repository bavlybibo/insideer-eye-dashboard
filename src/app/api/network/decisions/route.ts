import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { listOperationalAlerts } from "@/services/operational-alert.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("network.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const alerts = await listOperationalAlerts(auth.scope);
  const decisions = alerts.alerts.filter((alert) => Boolean(alert.destination)).map((alert) => ({
    id: alert.fingerprint,
    title: alert.title,
    status: alert.status,
    severity: alert.severity,
    recommendation: alert.incidentId ? "Continue incident investigation" : "Review evidence and create an incident when containment is justified",
    owner: alert.ownerId,
    destination: alert.destination,
    lastObservedAt: alert.lastObservedAt,
    occurrenceCount: alert.occurrenceCount,
    href: `/alerts/${encodeURIComponent(alert.fingerprint)}`,
    executionState: "human_review_required",
  }));
  return apiOk(decisions, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request), pagination: { page: 1, pageSize: decisions.length || 25, total: decisions.length } });
}
