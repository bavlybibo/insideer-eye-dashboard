import { apiError, apiOk } from "@/lib/api/response";
import { localBreakGlassEnabled, oidcEnabled, oidcProviderLabel } from "@/lib/auth/oidc";
import { resolveTenantAuthContext } from "@/lib/auth/tenant-context";

export async function GET(request: Request) {
  let tenant;
  try {
    tenant = resolveTenantAuthContext(request.headers);
  } catch {
    return apiError("This application hostname is not mapped to an authentication tenant.", 421, undefined, "ACCESS_DENIED");
  }
  return apiOk(
    {
      oidcEnabled: oidcEnabled(tenant),
      localBreakGlassEnabled: localBreakGlassEnabled(tenant),
      providerLabel: oidcProviderLabel(tenant),
      tenantLabel: tenant.displayName,
    },
    { source: "backend-core", scope: tenant },
  );
}
