import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { listCanonicalIntegrationEvents } from "@/services/data-fabric";
import type { CanonicalEventKind } from "@/types/data-fabric";

const KINDS = new Set<CanonicalEventKind>(["authentication","account_change","network_activity","dns_activity","api_activity","detection_finding","incident_finding","vulnerability_finding","service_management","other"]);

export async function GET(request: Request) {
  const auth = await authorizeApi("integrations.view", request); const correlationId = getCorrelationId(request);
  if (!auth.ok) return apiError(auth.message, auth.status, undefined, auth.status === 401 ? "AUTH_REQUIRED" : "ACCESS_DENIED", { correlationId });
  const url = new URL(request.url); const rawKind = url.searchParams.get("kind"); const rawLimit = Number(url.searchParams.get("limit") ?? "250");
  const kind = rawKind && KINDS.has(rawKind as CanonicalEventKind) ? rawKind as CanonicalEventKind : undefined;
  const since = url.searchParams.get("since") || undefined; const connectorId = url.searchParams.get("connectorId") || undefined;
  return apiOk(await listCanonicalIntegrationEvents(auth.scope, { connectorId, kind, since, limit: Number.isFinite(rawLimit) ? rawLimit : 250 }), { scope: auth.scope, correlationId });
}
