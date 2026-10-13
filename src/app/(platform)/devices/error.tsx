"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Device data could not be loaded" description="The endpoint inventory provider or Devices API could not be reached. No scan, isolation or policy change was performed." />;
}
