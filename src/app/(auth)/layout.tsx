import type { ReactNode } from "react";

import { Brand } from "@/components/shared/brand";
import { ModernAuthBackdrop } from "@/components/ui/modern-login-signup";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <ModernAuthBackdrop>
      <main className="auth-professional-shell min-h-dvh">
        <div className="mx-auto flex min-h-dvh w-full max-w-[1500px] flex-col px-4 py-4 sm:px-7 lg:px-10">
          <header className="auth-brand-header flex min-h-12 items-center justify-between gap-4 pb-3">
            <Brand />
            <div className="hidden items-center gap-3 text-xs font-medium text-slate-400 sm:flex">
              <span className="rounded-full border border-cyan-400/15 bg-cyan-400/[0.035] px-3 py-1.5 text-cyan-100/70">Encrypted access</span>
              <span className="rounded-full border border-emerald-400/15 bg-emerald-400/[0.035] px-3 py-1.5 text-emerald-100/70">Gateway operational</span>
            </div>
          </header>
          <div className="flex flex-1 items-center justify-center py-5 lg:py-7">{children}</div>
          <footer className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-slate-500">
            <span>INSIDEER EYE · secure operations workspace</span>
            <span>Organization scoped · Audited access · Provider truth preserved</span>
          </footer>
        </div>
      </main>
    </ModernAuthBackdrop>
  );
}
