import { ArrowLeft, ExternalLink, ShieldCheck } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { oidcEnabled, oidcProviderLabel } from "@/lib/auth/oidc";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";

export default async function VerifyMfaPage() {
  let tenant;
  try {
    tenant = resolveTenantAuthContext(await headers());
  } catch {
    notFound();
  }
  const enterpriseSso = oidcEnabled(tenant);
  const providerLabel = oidcProviderLabel(tenant);

  return (
    <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.055] p-7 shadow-[0_35px_120px_-45px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:p-9">
      <div className="grid size-12 place-items-center rounded-2xl border border-blue-400/20 bg-blue-400/10 text-blue-300"><ShieldCheck className="size-5" /></div>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[.14em] text-blue-200/70">Multi-factor authentication · {tenant.displayName}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">MFA stays with your identity provider</h1>
      <p className="mt-2 text-sm leading-6 text-white/55">Insideer Eye does not run a second, local MFA challenge for workforce SSO. The configured provider performs MFA and returns a verified identity inside this tenant boundary.</p>
      <div className="mt-6 rounded-2xl border border-white/8 bg-black/15 p-4 text-xs leading-5 text-white/58">Never enter an MFA recovery code into an Insideer Eye support ticket or remote-support chat. If an authentication challenge is unexpected, return to sign in and restart the trusted SSO flow.</div>
      {enterpriseSso ? <Button asChild className="mt-5 w-full" variant="secondary"><Link href="/api/auth/oidc/start?rememberMe=false&returnTo=%2F"><ExternalLink />Continue with {providerLabel}</Link></Button> : null}
      <Button asChild variant="ghost" className="mt-2 w-full text-white/70 hover:bg-white/8 hover:text-white"><Link href="/login"><ArrowLeft />Return to sign in</Link></Button>
    </section>
  );
}
