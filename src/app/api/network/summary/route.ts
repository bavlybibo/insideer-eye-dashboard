import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveNetwork } from "@/services/operational-views.service";
import { getLiveNetworkDomains, getLiveNetworkSensors } from "@/services/operational-network.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("network.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const [network, domains, sensors] = await Promise.all([
    getLiveNetwork(auth.scope),
    getLiveNetworkDomains(auth.scope),
    getLiveNetworkSensors(auth.scope),
  ]);
  return apiOk({
    generatedAt: network.generatedAt,
    summary: network.summary,
    recentActivity: network.paths.slice(0, 50),
    domains: domains.domains.slice(0, 50),
    sensors: sensors.sensors,
    truthState: "agent_observed",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
