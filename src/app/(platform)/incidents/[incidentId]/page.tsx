import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { API_CONTRACTS } from "@/config/api-contracts";
import { hasPermission } from "@/config/rbac";
import { IncidentDetailWorkspace } from "@/features/incidents/components/incident-detail-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { ApiError } from "@/services/http-client";
import { serverApiRequest } from "@/services/server-api";
import { getIncidentCenterData } from "@/services/incident.service";
import { getUserManagementData } from "@/services/user.service";
import type { ApiEnvelope } from "@/types/control-plane";
import type { IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident } from "@/types/incident";
import type { SocEntityGraph } from "@/types/soc";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ incidentId: string }>;
}): Promise<Metadata> {
  const { incidentId } = await params;
  return { title: `Incident ${incidentId}` };
}

export default async function IncidentDetailPage({
  params,
}: {
  params: Promise<{ incidentId: string }>;
}) {
  const user = await requirePagePermission("incidents.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "incidents.view")) redirect("/unauthorized");

  const { incidentId } = await params;
  let response: ApiEnvelope<{ incident: Incident; caseWorkspace: IncidentCaseWorkspace | null; investigation: { entityGraph: SocEntityGraph } }>;
  try {
    response = await serverApiRequest<ApiEnvelope<{ incident: Incident; caseWorkspace: IncidentCaseWorkspace | null; investigation: { entityGraph: SocEntityGraph } }>>(
      API_CONTRACTS.soc.incident(incidentId),
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const [center, directory] = await Promise.all([
    getIncidentCenterData(user),
    getUserManagementData(user),
  ]);
  const endpointUser = response.data.incident.entities.find((entity) => entity.type === "user");
  const linkedUser = endpointUser
    ? directory.users.find((candidate) => candidate.id === endpointUser.id)
      ?? directory.users.find((candidate) => candidate.identityContext?.endpointUserKeys.includes(endpointUser.id))
    : undefined;
  const relatedIdentity = linkedUser ? {
    id: linkedUser.id,
    name: linkedUser.name,
    email: linkedUser.email,
    authority: linkedUser.identityContext?.authority ?? "endpoint_only",
    linkState: linkedUser.identityContext?.linkState ?? "unlinked",
  } : undefined;

  return (
    <IncidentDetailWorkspace
      incident={response.data.incident}
      caseWorkspace={response.data.caseWorkspace}
      entityGraph={response.data.investigation.entityGraph}
      relatedIncidents={center.incidents}
      canManage={hasPermission(user.role, "incidents.manage")}
      canContactEmployee={hasPermission(user.role, "support.message")}
      relatedIdentity={relatedIdentity}
    />
  );
}
