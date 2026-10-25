import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getIntegrationWorkspace } from "@/services/data-fabric";
import { IntegrationWorkspaceView } from "@/features/integrations/integration-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Open Data Fabric & Integrations" };

export default async function IntegrationsPage() {
  const user = await requirePagePermission("integrations.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "integrations.view")) redirect("/unauthorized");
  const workspace = await getIntegrationWorkspace(user);
  return <IntegrationWorkspaceView initial={workspace} canManage={hasPermission(user.role, "integrations.manage")} />;
}
