import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getRuntimeReadinessEvidence } from "@/platform/runtime/readiness";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("organization.platform_health.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const [snapshot, runtimeEvidence] = await Promise.all([
    getEndpointSnapshot(auth.scope, 50),
    getRuntimeReadinessEvidence({ recordHeartbeat: true }),
  ]);
  return apiOk({
    observedAt: snapshot.observedAt,
    database: { state: runtimeEvidence.status === "ready" ? "connected" : "degraded", source: "PostgreSQL runtime evidence", evidence: runtimeEvidence },
    agentControlPlane: { state: snapshot.agents.length ? "connected" : "awaiting_agent", agents: snapshot.agents.length, healthy: snapshot.agents.filter((agent) => agent.status === "healthy").length },
    externalProviders: {
      identity: { configured: Boolean(process.env.INSIDEER_IDENTITY_API_URL), source: "deployment configuration" },
      device: { configured: Boolean(process.env.INSIDEER_DEVICE_API_URL), source: "deployment configuration" },
      dataFabric: { workspace: "/integrations", source: "connector runtime" },
    },
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
