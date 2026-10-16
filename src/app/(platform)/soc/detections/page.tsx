import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { DetectionEngineeringWorkspace } from "@/features/soc/detection-engineering-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getHuntingSchema } from "@/services/agent-hunting.service";
import { getDetectionEngineeringOverview } from "@/services/soc/detection-rule.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Detection Lab" };

export default async function DetectionEngineeringPage() {
  const user = await requirePagePermission("detections.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "detections.view")) redirect("/unauthorized");

  return (
    <DetectionEngineeringWorkspace
      canManageDetections={hasPermission(user.role, "detections.manage")}
      canManageHunts={hasPermission(user.role, "hunting.manage")}
      data={await getDetectionEngineeringOverview(user, user.id)}
      schema={getHuntingSchema()}
    />
  );
}
