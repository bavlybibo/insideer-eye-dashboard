"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Settings Center could not be loaded" description="No personal or organization setting was published. Retry the read-only configuration request." />;
}
