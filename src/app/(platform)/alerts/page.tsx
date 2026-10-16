import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { AlertsWorkspace } from "@/features/alerts/alerts-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { enrichOperationalAlertsWithIdentity } from "@/services/operational-alert-identity.service";
import { listOperationalAlerts } from "@/services/operational-alert.service";
import { getUserManagementData } from "@/services/user.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Operational Alerts" };
export default async function AlertsPage() {
  const user = await requirePagePermission("incidents.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "incidents.view")) redirect("/unauthorized");
  const [center, directory] = await Promise.all([
    listOperationalAlerts(user),
    getUserManagementData(user),
  ]);
  return (
    <AlertsWorkspace
      initialData={enrichOperationalAlertsWithIdentity(center, directory.users)}
      canManage={hasPermission(user.role, "incidents.manage")}
      operatorId={user.id}
    />
  );
}
