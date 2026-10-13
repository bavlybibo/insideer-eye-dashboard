"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background p-6 text-foreground">
      <div className="max-w-md text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-danger/10 text-danger">
          <AlertTriangle />
        </div>
        <h1 className="mt-5 text-xl font-semibold">The workspace hit an error</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          No action was executed. Try loading this view again, then review the
          application logs if the issue continues.
        </p>
        <Button className="mt-5" onClick={reset}>
          <RotateCcw /> Try again
        </Button>
      </div>
    </div>
  );
}
