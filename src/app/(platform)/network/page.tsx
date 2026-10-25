import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { NetworkWorkspacePage } from "@/features/network-workspace/network-workspace-page";
import { hasPermission } from "@/config/rbac";

export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await requirePagePermission("network.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "network.view")) redirect("/unauthorized");
  return <NetworkWorkspacePage user={user} view="overview" />;
}
