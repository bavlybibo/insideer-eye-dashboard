import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { SocOperationsWorkspace } from "@/features/soc/soc-operations-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getSocOverview } from "@/services/soc/overview.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "SOC Operations" };

export default async function SocOperationsPage() {
  const user = await requirePagePermission("soc.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "soc.view")) redirect("/unauthorized");
  const data = await getSocOverview(user, user.id);
  return (
    <SocOperationsWorkspace
      data={data}
      canFleetRespond={hasPermission(user.role, "soc.response.manage")}
      canManageHunts={hasPermission(user.role, "hunting.manage")}
      canSyncExposure={hasPermission(user.role, "exposure.sync")}
    />
  );
}
