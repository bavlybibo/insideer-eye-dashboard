import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { listOperationalAlerts } from "@/services/operational-alert.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("dashboard.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const alerts = await listOperationalAlerts(auth.scope);
  const decisions = alerts.alerts
    .filter((alert) => !["resolved", "suppressed"].includes(alert.status))
    .map((alert) => ({
      id: alert.fingerprint,
      version: 1,
      title: alert.title,
      summary: alert.summary,
      severity: alert.severity,
      status: alert.status,
      owner: alert.ownerId ?? "Unassigned",
      evidenceCount: alert.eventIds.length,
      occurrenceCount: alert.occurrenceCount,
      userId: alert.userId,
      deviceId: alert.deviceId,
      destination: alert.destination,
      incidentId: alert.incidentId,
      lastObservedAt: alert.lastObservedAt,
      actions: [
        { id: "review-alert", label: "Review alert evidence", supported: true, href: `/alerts/${encodeURIComponent(alert.fingerprint)}` },
        { id: "create-incident", label: "Create or open incident", supported: true, href: alert.incidentId ? `/incidents?selected=${encodeURIComponent(alert.incidentId)}` : `/alerts/${encodeURIComponent(alert.fingerprint)}` },
      ],
      truthState: "operational_alert",
    }));
  return apiOk({ decisions, updatedAt: alerts.generatedAt, environmentLabel: auth.scope.environmentId, providerHealth: [{ id: "alerts", label: "Operational Alerts", state: "connected", updatedAt: alerts.generatedAt }] }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
