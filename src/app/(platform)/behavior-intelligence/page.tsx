import type { Metadata } from "next";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { BehaviorIntelligenceWorkspace } from "@/features/behavior-intelligence/workspace";
export const metadata: Metadata = { title: "Behavior Intelligence" };
export default async function BehaviorIntelligencePage() {
  const user = await requirePagePermission("risk.view");
  return (
    <BehaviorIntelligenceWorkspace
      canAnalyze={hasPermission(user.role, "detections.manage")}
      canReview={hasPermission(user.role, "incidents.manage")}
      canBind={hasPermission(user.role, "users.manage")}
    />
  );
}
