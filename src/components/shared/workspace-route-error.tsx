"use client";

import { ArrowLeft, RotateCcw } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";

type WorkspaceRouteErrorProps = {
  reset: () => void;
  title?: string;
  description?: string;
};

export function WorkspaceRouteError({
  reset,
  title = "This workspace could not be loaded",
  description = "No policy, access, remediation or provider action was executed. The last stable navigation context remains available.",
}: WorkspaceRouteErrorProps) {
  return (
    <main className="grid min-h-[calc(100dvh-8rem)] place-items-center px-4 py-10">
      <DataState
        className="w-full max-w-xl"
        state="error"
        presentation="panel"
        title={title}
        description={description}
        action={
          <>
            <Button onClick={reset}>
              <RotateCcw /> Retry workspace
            </Button>
            <Button asChild variant="outline">
              <Link href="/">
                <ArrowLeft /> Situation room
              </Link>
            </Button>
          </>
        }
      />
    </main>
  );
}
