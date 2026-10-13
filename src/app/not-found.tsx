import { ArrowLeft, SearchX } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background p-6 text-foreground">
      <div className="max-w-md text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <SearchX />
        </div>
        <p className="mt-5 text-sm font-semibold uppercase tracking-[0.2em] text-primary">
          404
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Workspace not found</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          The requested workspace does not exist or is unavailable to your role.
        </p>
        <Button asChild className="mt-5">
          <Link href="/">
            <ArrowLeft /> Return to overview
          </Link>
        </Button>
      </div>
    </div>
  );
}
