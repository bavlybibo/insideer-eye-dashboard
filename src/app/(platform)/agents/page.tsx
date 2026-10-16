import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { AgentManagementWorkspace } from "@/features/agents/components/agent-management-workspace";
import { createAgentDataProvider } from "@/features/agents/providers/agent-provider-factory";
import { requirePagePermission } from "@/lib/auth/page-authorization";

export const metadata: Metadata = { title: "Agent Fleet" };

export default async function AgentFleetPage() {
  const user = await requirePagePermission("agents.view");
  if (!user) return redirect("/login");
  if (!hasPermission(user.role, "agents.view")) redirect("/unauthorized");
  const data = await createAgentDataProvider(user).getWorkspace();
  return (
    <AgentManagementWorkspace
      data={data}
      canManage={hasPermission(user.role, "agents.manage")}
      canEnroll={hasPermission(user.role, "agents.enroll")}
      canViewReadiness={hasPermission(user.role, "agents.backend_readiness.view")}
    />
  );
}
