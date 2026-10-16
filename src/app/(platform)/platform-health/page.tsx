import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { PlatformHealthWorkspace } from "@/features/soc/platform-health-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getPlatformHealth } from "@/services/soc/platform-health.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Platform Health" };

export default async function PlatformHealthPage() {
  const user = await requirePagePermission("soc.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "soc.view")) redirect("/unauthorized");
  const data = await getPlatformHealth(user, user.id);
  return (
    <PlatformHealthWorkspace
      data={data}
      canManageHunts={hasPermission(user.role, "hunting.manage")}
      canExport={hasPermission(user.role, "hunting.export")}
      canRollout={hasPermission(user.role, "policies.rollout")}
    />
  );
}
