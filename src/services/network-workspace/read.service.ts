import "server-only";
import { authorizeApi } from "@/lib/api/auth";
import { networkSensorConfiguration } from "@/lib/network-sensor/config";
import { composeNetworkWorkspace, type WorkspaceReadInput } from "@/lib/network-workspace/compose";
import { exactNetworkScope } from "@/lib/network-workspace/project-network";
import { getLiveNetworkWorkspace } from "@/services/operational-network.service";
import type { NetworkReadObservation } from "@/types/network-sensor";
import type { NetworkWorkspaceAccess } from "@/types/network-workspace-read";
import type { EntityScope } from "@/types/tenancy";

type EndpointWorkspace = Awaited<ReturnType<typeof getLiveNetworkWorkspace>>;
type Dependencies = {
  endpoint: (scope: EntityScope) => Promise<EndpointWorkspace>;
  network: (scope: EntityScope) => Promise<WorkspaceReadInput<NetworkReadObservation>>;
  access: (scope: EntityScope) => Promise<NetworkWorkspaceAccess>;
  now: () => Date;
};
async function workspaceAccess(scope: EntityScope): Promise<NetworkWorkspaceAccess> {
  const results = await Promise.all(["network.connection.view", "network.sensor.view", "network.evidence.view"].map(async (permission) => {
    const result = await authorizeApi(permission as "network.connection.view" | "network.sensor.view" | "network.evidence.view");
    return result.ok && exactNetworkScope(result.scope, scope);
  }));
  return { connections: results[0], sensors: results[1], evidence: results[2] };
}
const defaults: Dependencies = {
  endpoint: getLiveNetworkWorkspace,
  // 048 is staged and has no approved isolated database. N2 registers no DB read
  // or fixture flag in product runtime. A future qualified read port can replace
  // this seam explicitly; configuration alone cannot manufacture sensor data.
  network: async () => ({ state: networkSensorConfiguration().enabled ? "NOT_CONFIGURED" : "DISABLED", rows: [] }),
  access: workspaceAccess, now: () => new Date(),
};
export async function getNetworkWorkspaceRead(scope: EntityScope, dependencies: Partial<Dependencies> = {}) {
  const deps = { ...defaults, ...dependencies };
  const [endpointResult, networkResult] = await Promise.allSettled([deps.endpoint(scope), deps.network(scope)]);
  const network = networkResult.status === "fulfilled" ? networkResult.value : { state: "UNAVAILABLE" as const, rows: [] };
  let access: NetworkWorkspaceAccess = { connections: false, sensors: false, evidence: false };
  if (["AVAILABLE", "DEGRADED"].includes(network.state)) {
    try { access = await deps.access(scope); } catch { /* deny only the independent provider */ }
  }
  const endpoint = endpointResult.status === "fulfilled" ? endpointResult.value : null;
  const model = composeNetworkWorkspace(scope, { state: endpoint ? "AVAILABLE" : "UNAVAILABLE", rows: endpoint?.data.paths ?? [] },
    !access.connections && !access.sensors && !access.evidence && ["AVAILABLE", "DEGRADED"].includes(network.state) ? { state: "RESTRICTED", rows: [] } : network, access, deps.now());
  // Never pass a rejected foreign-scope endpoint payload into legacy children.
  const safeEndpoint = model.providers[0].rejected || model.providers[0].state === "UNAVAILABLE" ? null : endpoint;
  return { model, endpoint: safeEndpoint };
}
