import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("organization.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const snapshot = await getEndpointSnapshot(auth.scope, 50);
  return apiOk({
    observedAt: snapshot.observedAt,
    steps: [
      { id: "database", label: "PostgreSQL persistence", state: "complete" },
      { id: "agent", label: "Enroll a Native Agent", state: snapshot.agents.length ? "complete" : "required" },
      { id: "identity", label: "Connect an authoritative identity provider", state: process.env.INSIDEER_IDENTITY_API_URL ? "complete" : "not_configured" },
      { id: "data-fabric", label: "Connect optional third-party security sources in Data Fabric", state: "optional", href: "/integrations" },
    ],
    connectedAgents: snapshot.agents.length,
    truthState: "runtime_configuration",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
