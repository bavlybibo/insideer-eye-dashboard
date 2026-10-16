import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { ROLE_HOME_ROUTES } from "@/config/rbac";
import { LoginExperience } from "@/features/auth/components/login-experience";
import { localBreakGlassEnabled, oidcEnabled, oidcProviderLabel } from "@/lib/auth/oidc";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";

function safeReturnTo(value?: string) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; ssoError?: string }>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(params.returnTo);
  const user = await getCurrentUser();
  if (user) redirect(returnTo === "/" ? ROLE_HOME_ROUTES[user.role] : returnTo);

  let tenant;
  try {
    tenant = resolveTenantAuthContext(await headers());
  } catch {
    notFound();
  }
  return (
    <LoginExperience
      authCapabilities={{
        oidcEnabled: oidcEnabled(tenant),
        localBreakGlassEnabled: localBreakGlassEnabled(tenant),
        providerLabel: oidcProviderLabel(tenant),
        tenantLabel: tenant.displayName,
      }}
      returnTo={returnTo}
      ssoError={params.ssoError}
    />
  );
}
