"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Network data could not be loaded" description="The Network Monitoring Service or Backend API Gateway may be unavailable. No network action was performed." />;
}
