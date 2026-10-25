import { redirect } from "next/navigation";

import { EndpointControlWorkspace } from "@/components/operational/endpoint-control-workspace";
import type { WorkspaceTab } from "@/components/operational/endpoint-control-model";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import {
  buildEndpointActivity,
  endpointUserManagementData,
  getEndpointSnapshot,
} from "@/services/endpoint-intelligence.service";

export const dynamic = "force-dynamic";

const workspaceTabs = new Set<WorkspaceTab>([
  "overview", "processes", "user-context", "network", "usb-files", "registry", "detection", "investigation",
  "exposure", "enterprise", "hunting", "runtime-readiness", "policy", "telemetry",
]);

export default async function EndpointControlPage({ searchParams }: { searchParams: Promise<{ agent?: string; tab?: string }> }) {
  const operator = await requirePagePermission("agents.view");
  if (!operator) redirect("/login");
  if (!hasPermission(operator.role, "agents.view")) redirect("/unauthorized");
  const { agent: initialAgentId, tab } = await searchParams;
  const initialTab = workspaceTabs.has(tab as WorkspaceTab) ? (tab as WorkspaceTab) : "overview";

  // One snapshot powers the whole workspace. 0.45 fetched the endpoint dataset twice
  // (8k events + another user-service snapshot) on every navigation to this page.
  const snapshot = await getEndpointSnapshot(operator, 3_000);
  const directory = endpointUserManagementData(snapshot);
  const eventsByDevice = Map.groupBy(
    snapshot.events.filter((event) => event.deviceId),
    (event) => event.deviceId as string,
  );
  const endpointActivities = Object.fromEntries(
    snapshot.agents.map((agent) => [agent.deviceId, buildEndpointActivity(eventsByDevice.get(agent.deviceId) ?? [])]),
  );

  return (
    <EndpointControlWorkspace
      agents={snapshot.agents}
      canCommand={hasPermission(operator.role, "agents.command.create")}
      endpointActivities={endpointActivities}
      initialAgentId={initialAgentId}
      initialTab={initialTab}
      observedAt={snapshot.observedAt}
      users={directory.users}
    />
  );
}
