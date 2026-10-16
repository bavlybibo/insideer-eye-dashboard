"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Identity data could not be loaded" description="The identity directory provider or Users API could not be reached. No access or account change was performed." />;
}
