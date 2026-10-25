import { NetworkWorkspace, type NetworkWorkspaceView } from "@/features/network-workspace/network-workspace";
import { EndpointNetworkOverview } from "@/features/network-workspace/endpoint-network-overview";
import { LiveNetworkView } from "@/features/network-live/live-network-view";
import { getNetworkWorkspaceRead } from "@/services/network-workspace/read.service";
import { getUserManagementData } from "@/services/user.service";
import type { SessionUser } from "@/types/user";

export async function NetworkWorkspacePage({ user, view }: { user: SessionUser; view: NetworkWorkspaceView }) {
  const { model, endpoint } = await getNetworkWorkspaceRead(user);
  const directory = view === "overview" && endpoint ? await getUserManagementData(user).catch(() => ({ users: [] })) : { users: [] };
  const legacyAvailable = Boolean(endpoint && (view === "sensors" ? endpoint.sensors.sensors.length : view === "investigations" ? endpoint.alerts.alerts.some((alert) => alert.destination || alert.processName) : endpoint.data.paths.length));
  const context = endpoint ? view === "overview" ? <EndpointNetworkOverview data={endpoint.data} directory={directory} />
    : <LiveNetworkView data={endpoint.data} sensors={endpoint.sensors} alerts={endpoint.alerts} view={view} embedded /> : null;
  return <NetworkWorkspace key={view} model={model} view={view} endpointContext={context} legacyAvailable={legacyAvailable} endpointMetrics={endpoint?.data.summary} />;
}
