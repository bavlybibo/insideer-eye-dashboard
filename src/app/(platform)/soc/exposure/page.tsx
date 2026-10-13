import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { SocExposureWorkspace } from "@/features/soc/soc-exposure-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getExposureRemediationWorkspace } from "@/services/exposure-remediation";
import { getSocEntityExposureGraph } from "@/services/soc/entity-graph.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Exposure → Remediation" };

export default async function SocExposurePage() {
  const user = await requirePagePermission("soc.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "soc.view")) redirect("/unauthorized");
  const [entityGraph, remediation] = await Promise.all([
    getSocEntityExposureGraph(user, { windowHours: 24, maxNodes: 180 }),
    getExposureRemediationWorkspace(user),
  ]);
  return <SocExposureWorkspace entityGraph={entityGraph} remediation={remediation} canManage={hasPermission(user.role, "remediation.manage")} canApprove={hasPermission(user.role, "remediation.approve")} />;
}
