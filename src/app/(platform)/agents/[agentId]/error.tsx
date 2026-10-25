"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Agent detail is unavailable" description="The control plane could not assemble this scoped Agent identity. No synthetic row was substituted." />;
}
