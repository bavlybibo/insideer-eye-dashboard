import type { Metadata } from "next";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { BehaviorIntelligenceWorkspace } from "@/features/behavior-intelligence/workspace";
export const metadata: Metadata = { title: "Behavior Intelligence" };
export default async function BehaviorIntelligencePage({
  searchParams,
}: {
  searchParams: Promise<{ analysis?: string | string[]; user?: string | string[]; endpoint?: string | string[] }>;
}) {
  const params = await searchParams;
  const requested = params.analysis;
  const initialUserId = typeof params.user === "string" && params.user.length <= 200 ? params.user : "";
  const initialEndpointId = typeof params.endpoint === "string" && params.endpoint.length <= 200 ? params.endpoint : "";
  const initialAnalysisId = typeof requested === "string" && requested.length <= 200 ? requested : "";
  const user = await requirePagePermission("risk.view");
  return (
    <BehaviorIntelligenceWorkspace
      initialAnalysisId={initialAnalysisId}
      initialUserId={initialUserId}
      initialEndpointId={initialEndpointId}
      canAnalyze={hasPermission(user.role, "detections.manage")}
      canReview={hasPermission(user.role, "incidents.manage")}
      canBind={hasPermission(user.role, "users.manage")}
    />
  );
}
