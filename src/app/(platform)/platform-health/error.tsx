"use client";

import { useEffect } from "react";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function PlatformHealthError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Platform health render failed", error); }, [error]);
  return <WorkspaceRouteError reset={reset} title="Runtime evidence could not be loaded" description="Existing endpoint and audit evidence remains unchanged. Retry the read-only readiness query." />;
}
