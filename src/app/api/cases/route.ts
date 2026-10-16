import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("incidents.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const snapshot = await getEndpointSnapshot(auth.scope, 2_000);
  return apiOk({
    generatedAt: snapshot.observedAt,
    cases: snapshot.incidents,
    summary: {
      total: snapshot.incidents.length,
      open: snapshot.incidents.filter((incident) => incident.status !== "resolved").length,
      critical: snapshot.incidents.filter((incident) => incident.severity === "critical" && incident.status !== "resolved").length,
    },
    truthState: "incident_repository",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
