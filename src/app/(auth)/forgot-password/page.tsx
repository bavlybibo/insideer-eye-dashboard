import { ArrowLeft, ExternalLink, KeyRound, ShieldCheck } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { localBreakGlassEnabled, oidcEnabled, oidcProviderLabel } from "@/lib/auth/oidc";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";

export default async function ForgotPasswordPage() {
  let tenant;
  try {
    tenant = resolveTenantAuthContext(await headers());
  } catch {
    notFound();
  }
  const enterpriseSso = oidcEnabled(tenant);
  const breakGlass = localBreakGlassEnabled(tenant);
  const providerLabel = oidcProviderLabel(tenant);

  return (
    <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.055] p-7 shadow-[0_35px_120px_-45px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:p-9">
      <div className="grid size-12 place-items-center rounded-2xl border border-blue-400/20 bg-blue-400/10 text-blue-300"><KeyRound className="size-5" /></div>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[.14em] text-blue-200/70">Identity recovery · {tenant.displayName}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Trouble signing in?</h1>
      <p className="mt-2 text-sm leading-6 text-white/55">Insideer Eye does not issue or reset normal workforce passwords. Account recovery and multi-factor recovery remain with the authoritative enterprise identity provider for this tenant.</p>

      <div className="mt-6 space-y-3">
        {enterpriseSso ? (
          <div className="rounded-2xl border border-blue-400/15 bg-blue-400/[0.06] p-4">
            <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-blue-300" /><div><strong className="text-sm">Recover through {providerLabel}</strong><p className="mt-1 text-xs leading-5 text-white/55">Use your organization&apos;s password or MFA recovery process, then return here and continue with SSO. Insideer Eye never asks for your provider recovery codes.</p></div></div>
            <Button asChild className="mt-4 w-full" variant="secondary"><Link href="/api/auth/oidc/start?rememberMe=false&returnTo=%2F"><ExternalLink />Continue to {providerLabel}</Link></Button>
          </div>
        ) : (
          <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.05] p-4 text-xs leading-5 text-white/58">Enterprise SSO is not configured for this tenant. Ask the deployment owner which authoritative identity service should be used before attempting account recovery.</div>
        )}

        {breakGlass ? <div className="rounded-2xl border border-red-400/15 bg-red-400/[0.045] p-4 text-xs leading-5 text-white/58"><strong className="text-red-200">Emergency account recovery is deliberately not self-service.</strong> Break-glass credentials must be recovered or rotated out-of-band by the deployment owner under the organization&apos;s emergency-access procedure.</div> : null}
      </div>

      <Button asChild variant="ghost" className="mt-6 w-full text-white/70 hover:bg-white/8 hover:text-white"><Link href="/login"><ArrowLeft />Return to sign in</Link></Button>
    </section>
  );
}
