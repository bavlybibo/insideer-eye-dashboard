import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { SocEntityGraphWorkspace } from "@/features/soc/soc-entity-graph-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getSocEntityExposureGraph } from "@/services/soc/entity-graph.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entity & Exposure Graph" };

export default async function EntityGraphPage({ searchParams }: { searchParams: Promise<{ windowHours?: string }> }) {
  const user = await requirePagePermission("soc.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "soc.view")) redirect("/unauthorized");
  const params = await searchParams;
  const requested = Number(params.windowHours ?? "24");
  const windowHours = [6, 24, 72, 168].includes(requested) ? requested : 24;
  const graph = await getSocEntityExposureGraph(user, { windowHours, maxNodes: 240 });
  return <SocEntityGraphWorkspace canManageCriticality={hasPermission(user.role, "exposure.criticality.manage")} graph={graph} />;
}
