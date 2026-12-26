import type { ControlPlaneContext, EntityScope, Environment } from "@/types/tenancy";

export function scopedShellContext(
  scope: EntityScope,
  environments: readonly Environment[],
  tenantName?: string,
): ControlPlaneContext {
  const known = environments.find(
    (environment) =>
      environment.id === scope.environmentId &&
      environment.tenantId === scope.tenantId &&
      environment.organizationId === scope.organizationId,
  );
  return {
    tenant: {
      id: scope.tenantId,
      slug: scope.tenantId,
      name: tenantName || scope.tenantId,
      status: "active",
      dataRegion: "Not configured",
    },
    organization: { id: scope.organizationId, tenantId: scope.tenantId, name: scope.organizationId },
    // Unknown names/kinds remain explicit; deployment mode does not establish data-environment classification.
    environment: known
      ? { ...known }
      : {
          id: scope.environmentId,
          tenantId: scope.tenantId,
          organizationId: scope.organizationId,
          slug: scope.environmentId,
          name: scope.environmentId,
          kind: "unknown",
          status: "active",
        },
  };
}

export function resolveEnvironmentScope(
  scope: EntityScope,
  requestedId: string | null | undefined,
  environments: readonly Environment[],
): EntityScope | null {
  // Scope is an authority tuple, never the caller's entire session/user record.
  // Canonicalization also keeps deterministic input identity independent of the operator.
  if (!requestedId || requestedId === scope.environmentId)
    return {
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      environmentId: scope.environmentId,
    };
  const environment = environments.find(
    (item) =>
      item.id === requestedId && item.tenantId === scope.tenantId && item.organizationId === scope.organizationId,
  );
  return environment
    ? { tenantId: scope.tenantId, organizationId: scope.organizationId, environmentId: environment.id }
    : null;
}

// Read the reviewed server runtime boundary, never a build-inlined NEXT_PUBLIC value.
export function shellDeploymentMode(value: string | undefined) {
  const mode = value?.trim();
  return mode === "development" || mode === "qualification" || mode === "staging" || mode === "production"
    ? mode
    : "unknown";
}
