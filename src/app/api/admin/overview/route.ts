import { authorizeApi } from "@/lib/api/auth";
import { ROLE_LABELS, ROLE_PERMISSIONS } from "@/config/rbac";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("organization.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const snapshot = await getEndpointSnapshot(auth.scope, 100);
  return apiOk({
    scope: auth.scope,
    currentRole: { id: auth.user.role, label: ROLE_LABELS[auth.user.role], permissions: ROLE_PERMISSIONS[auth.user.role] },
    runtime: { agents: snapshot.agents.length, healthyAgents: snapshot.agents.filter((agent) => agent.status === "healthy").length, lastObservedAt: snapshot.observedAt },
    directories: { configured: Boolean(process.env.INSIDEER_IDENTITY_API_URL), count: process.env.INSIDEER_IDENTITY_API_URL ? 1 : 0 },
    dataFabric: { workspace: "/integrations", detail: "Connector health and delivery truth are maintained in Data Fabric." },
    truthState: "runtime_configuration",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
