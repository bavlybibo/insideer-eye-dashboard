"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Identity detail could not be loaded" description={error.message} />;
}
