import { ArrowLeft, LockKeyhole } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function UnauthorizedPage() {
  return (
    <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.055] p-7 text-center shadow-[0_35px_120px_-45px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:p-9">
      <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-red-400/20 bg-red-400/10 text-red-300">
        <LockKeyhole className="size-6" />
      </div>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">Access is restricted</h1>
      <p className="mt-2 text-sm leading-6 text-white/55">
        Your current signed-in role does not include the permission required for this module. Access remains denied server-side; request the minimum role change through your organization’s normal access-governance process.
      </p>
      <Button asChild variant="secondary" className="mt-6 w-full border-white/10 bg-white/8 text-white hover:bg-white/12">
        <Link href="/"><ArrowLeft /> Return to your workspace</Link>
      </Button>
    </section>
  );
}
