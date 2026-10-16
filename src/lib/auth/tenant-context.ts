import "server-only";

import { DEFAULT_ENTITY_SCOPE } from "@/config/tenant-defaults";
import { trustedProxyHeaders } from "@/lib/security/trusted-proxy";
import type { EntityScope } from "@/types/tenancy";

export type TenantAuthContext = EntityScope & {
  key: string;
  displayName: string;
  hostnames: string[];
  publicOrigin?: string;
  oidcConnectionKey: string;
  registrationAllowedEmailDomains: string[];
};

type TenantRegistryEntry = {
  key?: unknown;
  displayName?: unknown;
  hostnames?: unknown;
  publicOrigin?: unknown;
  tenantId?: unknown;
  organizationId?: unknown;
  environmentId?: unknown;
  oidcConnectionKey?: unknown;
  registrationAllowedEmailDomains?: unknown;
};

export class TenantAuthResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantAuthResolutionError";
  }
}

function normalizedHostname(value: string | null | undefined) {
  if (!value) return "";
  const first = value.split(",")[0]?.trim().toLowerCase() ?? "";
  if (first.startsWith("[")) {
    const closing = first.indexOf("]");
    return closing >= 0 ? first.slice(1, closing) : first;
  }
  return first.replace(/:\d+$/u, "").replace(/\.$/u, "");
}

function normalizedDomain(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase().replace(/^@/u, "") : "";
}

function nonEmptyString(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TenantAuthResolutionError(`AUTH_TENANT_REGISTRY_JSON entry is missing ${field}.`);
  }
  return value.trim();
}

function normalizeOrigin(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = nonEmptyString(value, "publicOrigin");
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new TenantAuthResolutionError("AUTH_TENANT_REGISTRY_JSON publicOrigin must be an absolute URL.");
  }
  if (parsed.pathname !== "/" || parsed.search || parsed.hash || parsed.username || parsed.password) {
    throw new TenantAuthResolutionError("Tenant publicOrigin must be an origin without path, query, credentials, or fragment.");
  }
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname))) {
    throw new TenantAuthResolutionError("Tenant publicOrigin must use HTTPS except for loopback development.");
  }
  return parsed.origin;
}

function parseRegistry(): TenantAuthContext[] {
  const configured = process.env.AUTH_TENANT_REGISTRY_JSON?.trim();
  if (!configured) {
    const origin = normalizeOrigin(process.env.APP_ORIGIN?.trim());
    const hostnames = origin ? [normalizedHostname(new URL(origin).host)] : ["127.0.0.1", "localhost"];
    const registrationDomains = (process.env.REGISTRATION_ALLOWED_EMAIL_DOMAINS || "")
      .split(",")
      .map(normalizedDomain)
      .filter(Boolean);
    return [{
      key: "default",
      displayName: process.env.AUTH_TENANT_DISPLAY_NAME?.trim() || "Insideer Eye",
      hostnames,
      publicOrigin: origin,
      oidcConnectionKey: "default",
      registrationAllowedEmailDomains: registrationDomains,
      ...DEFAULT_ENTITY_SCOPE,
    }];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(configured);
  } catch {
    throw new TenantAuthResolutionError("AUTH_TENANT_REGISTRY_JSON must contain valid JSON.");
  }
  if (!Array.isArray(parsed) || !parsed.length) {
    throw new TenantAuthResolutionError("AUTH_TENANT_REGISTRY_JSON must be a non-empty array.");
  }

  const contexts = parsed.map((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new TenantAuthResolutionError(`AUTH_TENANT_REGISTRY_JSON[${index}] must be an object.`);
    }
    const entry = raw as TenantRegistryEntry;
    const key = nonEmptyString(entry.key, `entry ${index} key`).toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/u.test(key)) {
      throw new TenantAuthResolutionError(`Tenant auth key ${key} is invalid.`);
    }
    const hostnames = Array.isArray(entry.hostnames)
      ? entry.hostnames.map((value) => normalizedHostname(typeof value === "string" ? value : "")).filter(Boolean)
      : [];
    if (!hostnames.length) throw new TenantAuthResolutionError(`Tenant auth entry ${key} requires at least one hostname.`);
    const publicOrigin = normalizeOrigin(entry.publicOrigin);
    if (publicOrigin && !hostnames.includes(normalizedHostname(new URL(publicOrigin).host))) {
      throw new TenantAuthResolutionError(`Tenant auth entry ${key} publicOrigin hostname must be present in hostnames.`);
    }
    const registrationAllowedEmailDomains = Array.isArray(entry.registrationAllowedEmailDomains)
      ? entry.registrationAllowedEmailDomains.map(normalizedDomain).filter(Boolean)
      : [];
    return {
      key,
      displayName: nonEmptyString(entry.displayName, `entry ${key} displayName`),
      hostnames: [...new Set(hostnames)],
      publicOrigin,
      oidcConnectionKey: typeof entry.oidcConnectionKey === "string" && entry.oidcConnectionKey.trim()
        ? entry.oidcConnectionKey.trim().toLowerCase()
        : key,
      registrationAllowedEmailDomains: [...new Set(registrationAllowedEmailDomains)],
      tenantId: nonEmptyString(entry.tenantId, `entry ${key} tenantId`),
      organizationId: nonEmptyString(entry.organizationId, `entry ${key} organizationId`),
      environmentId: nonEmptyString(entry.environmentId, `entry ${key} environmentId`),
    } satisfies TenantAuthContext;
  });

  const keys = new Set<string>();
  const hosts = new Set<string>();
  const scopes = new Set<string>();
  for (const context of contexts) {
    if (keys.has(context.key)) throw new TenantAuthResolutionError(`Duplicate tenant auth key ${context.key}.`);
    keys.add(context.key);
    const scopeKey = `${context.tenantId}|${context.organizationId}|${context.environmentId}`;
    if (scopes.has(scopeKey)) throw new TenantAuthResolutionError(`Duplicate tenant auth scope for ${context.key}.`);
    scopes.add(scopeKey);
    for (const hostname of context.hostnames) {
      if (hosts.has(hostname)) throw new TenantAuthResolutionError(`Hostname ${hostname} is assigned to more than one tenant.`);
      hosts.add(hostname);
    }
  }
  return contexts;
}

let registryCache: { raw: string; contexts: TenantAuthContext[] } | null = null;

export function getTenantAuthRegistry() {
  const raw = `${process.env.AUTH_TENANT_REGISTRY_JSON ?? ""}|${process.env.APP_ORIGIN ?? ""}|${process.env.REGISTRATION_ALLOWED_EMAIL_DOMAINS ?? ""}`;
  if (!registryCache || registryCache.raw !== raw) registryCache = { raw, contexts: parseRegistry() };
  return registryCache.contexts;
}

function requestedHostname(headers: Pick<Headers, "get">) {
  const forwarded = trustedProxyHeaders(headers) ? headers.get("x-forwarded-host") : null;
  return normalizedHostname(forwarded || headers.get("host"));
}

export function resolveTenantAuthContext(headers: Pick<Headers, "get">): TenantAuthContext {
  const hostname = requestedHostname(headers);
  const registry = getTenantAuthRegistry();
  const exact = registry.find((context) => context.hostnames.includes(hostname));
  if (exact) return exact;

  const defaultKey = process.env.AUTH_DEFAULT_TENANT_KEY?.trim().toLowerCase();
  if (defaultKey) {
    const fallback = registry.find((context) => context.key === defaultKey);
    if (!fallback) throw new TenantAuthResolutionError("AUTH_DEFAULT_TENANT_KEY does not match a configured tenant.");
    return fallback;
  }

  if (process.env.NODE_ENV !== "production" && registry.length === 1) return registry[0];
  throw new TenantAuthResolutionError("This hostname is not mapped to an authentication tenant.");
}

export function findTenantAuthContextByScope(scope: EntityScope) {
  return getTenantAuthRegistry().find((context) =>
    context.tenantId === scope.tenantId
    && context.organizationId === scope.organizationId
    && context.environmentId === scope.environmentId,
  ) ?? null;
}

export function tenantRegistrationEmailAllowed(context: TenantAuthContext, email: string) {
  if (!context.registrationAllowedEmailDomains.length) return true;
  const domain = normalizedDomain(email.split("@")[1]);
  return context.registrationAllowedEmailDomains.includes(domain);
}

export function tenantAuthScopeKey(context: EntityScope) {
  return `${context.tenantId}|${context.organizationId}|${context.environmentId}`;
}
