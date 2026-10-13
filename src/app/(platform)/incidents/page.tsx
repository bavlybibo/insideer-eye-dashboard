import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { IncidentCenterWorkspace } from "@/features/incidents/components/incident-center-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getIncidentCenterData } from "@/services/incident.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Incident Center" };

export default async function IncidentsPage() {
  const user = await requirePagePermission("incidents.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "incidents.view")) redirect("/unauthorized");

  const incidentData = await getIncidentCenterData(user);

  return (
    <IncidentCenterWorkspace
      data={incidentData}
      canManage={hasPermission(user.role, "incidents.manage")}
    />
  );
}
