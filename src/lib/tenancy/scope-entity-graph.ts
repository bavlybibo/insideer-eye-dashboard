import type { EntityScope } from "@/types/tenancy";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Applies the authoritative request scope to every entity-shaped object in an
 * API payload. An entity-shaped object is any plain object with a non-empty
 * string `id`. Scope values from the payload are intentionally overwritten so
 * browser-supplied or stale tenant identifiers can never escape through the
 * API boundary.
 */
export function scopeEntityGraph<T>(value: T, scope: EntityScope): T {
  const visited = new WeakMap<object, unknown>();

  function visit(input: unknown): unknown {
    if (Array.isArray(input)) {
      if (visited.has(input)) return visited.get(input);
      const output: unknown[] = [];
      visited.set(input, output);
      for (const item of input) output.push(visit(item));
      return output;
    }

    if (!isRecord(input)) return input;
    if (visited.has(input)) return visited.get(input);

    const output: Record<string, unknown> = {};
    visited.set(input, output);

    for (const [key, item] of Object.entries(input)) {
      output[key] = visit(item);
    }

    if (typeof input.id === "string" && input.id.trim().length > 0) {
      output.tenantId = scope.tenantId;
      output.organizationId = scope.organizationId;
      output.environmentId = scope.environmentId;
      if (scope.workspaceId) output.workspaceId = scope.workspaceId;
      if (scope.siteId) output.siteId = scope.siteId;
    }

    return output;
  }

  return visit(value) as T;
}

export function hasAuthoritativeEntityScope(
  value: unknown,
  scope: EntityScope,
): boolean {
  if (Array.isArray(value)) {
    return value.every((item) => hasAuthoritativeEntityScope(item, scope));
  }
  if (!isRecord(value)) return true;

  if (typeof value.id === "string" && value.id.trim().length > 0) {
    if (
      value.tenantId !== scope.tenantId ||
      value.organizationId !== scope.organizationId ||
      value.environmentId !== scope.environmentId
    ) {
      return false;
    }
  }

  return Object.values(value).every((item) =>
    hasAuthoritativeEntityScope(item, scope),
  );
}
