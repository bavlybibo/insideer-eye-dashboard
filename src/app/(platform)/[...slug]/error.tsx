"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function PlannedModuleError({ reset }: { reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="This operational workspace could not be loaded" description="No policy, remediation, access, provider or support action was performed. Retry the read-only workspace request." />;
}
