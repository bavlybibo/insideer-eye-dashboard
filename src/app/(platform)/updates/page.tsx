import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { EndpointRemediationWorkspace } from "@/features/remediation/endpoint-remediation-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getRemediationWorkspace } from "@/services/remediation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Endpoint Remediation" };

export default async function UpdatesPage() {
  const user = await requirePagePermission("remediation.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "remediation.view")) redirect("/unauthorized");
  return (
    <EndpointRemediationWorkspace
      canApprove={hasPermission(user.role, "remediation.approve")}
      canManage={hasPermission(user.role, "remediation.manage")}
      data={await getRemediationWorkspace(user)}
    />
  );
}
