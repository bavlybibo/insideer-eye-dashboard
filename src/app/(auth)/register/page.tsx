import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { ROLE_HOME_ROUTES } from "@/config/rbac";
import { RegisterExperience } from "@/features/auth/components/register-experience";
import { oidcProviderLabel } from "@/lib/auth/oidc";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect(ROLE_HOME_ROUTES[user.role]);
  let tenant;
  try {
    tenant = resolveTenantAuthContext(await headers());
  } catch {
    notFound();
  }
  return <RegisterExperience providerLabel={oidcProviderLabel(tenant)} tenantLabel={tenant.displayName} />;
}
