import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("employee.portal", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const snapshot = await getEndpointSnapshot(auth.scope, 2_000);
  return apiOk({
    generatedAt: snapshot.observedAt,
    agents: snapshot.agents,
    incidents: snapshot.incidents,
    recentActivity: snapshot.events.slice(0, 100),
    privacyBoundary: {
      collected: ["process names", "file metadata", "network destinations", "USB metadata", "device health"],
      excluded: ["screen content", "keystrokes", "clipboard content", "message content", "raw file content", "browser URLs"],
    },
    truthState: "agent_observed",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
