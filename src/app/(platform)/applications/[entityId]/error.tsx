"use client";
import { WorkspaceRouteError } from "@/components/shared/workspace-route-error";
export default function Error({ reset }: { reset: () => void }) { return <WorkspaceRouteError reset={reset} title="Entity context could not be loaded" />; }
