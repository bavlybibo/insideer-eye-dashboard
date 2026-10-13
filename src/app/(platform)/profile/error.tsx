"use client";

import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <WorkspaceRouteError reset={reset} title="Profile security could not be loaded" description="No password, MFA method, passkey or session was changed. Retry the account read request." />;
}
