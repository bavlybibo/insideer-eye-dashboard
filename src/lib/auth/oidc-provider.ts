import "server-only";

import type { TenantAuthContext } from "@/lib/auth/tenant-context";

type Discovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  response_types_supported?: string[];
  code_challenge_methods_supported?: string[];
  id_token_signing_alg_values_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
};

const discoveryCache = new Map<string, { value: Discovery; expires: number }>();
const supportedAlgorithms = new Set(["RS256", "PS256", "ES256"]);
const supportedClientAuth = new Set(["client_secret_basic", "client_secret_post"]);

export function oidcConnectionPrefix(context: TenantAuthContext) {
  const key = context.oidcConnectionKey.trim().toUpperCase().replace(/[^A-Z0-9]+/gu, "_");
  return key && key !== "DEFAULT" ? `OIDC_${key}_` : "OIDC_";
}

export function oidcSetting(context: TenantAuthContext, suffix: string): string | undefined {
  return process.env[`${oidcConnectionPrefix(context)}${suffix}`]?.trim();
}

export function requiredOidcSetting(context: TenantAuthContext, suffix: string): string {
  const value = oidcSetting(context, suffix);
  if (!value) throw new Error(`${oidcConnectionPrefix(context)}${suffix} is required.`);
  return value;
}

function canonicalUrl(value: string) {
  const url = new URL(value);
  return url.toString().replace(/\/$/u, "");
}

function loopback(hostname: string) {
  return ["localhost", "127.0.0.1", "::1"].includes(hostname);
}

function providerAllowedHosts(context: TenantAuthContext): Set<string> {
  const configured = oidcSetting(context, "PROVIDER_ALLOWED_HOSTS") || process.env.OIDC_PROVIDER_ALLOWED_HOSTS?.trim() || "";
  return new Set(configured.split(",").map((value: string) => value.trim().toLowerCase()).filter(Boolean));
}

function assertProviderUrl(context: TenantAuthContext, raw: string, label: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`OIDC ${label} is not a valid absolute URL.`);
  }
  const localDevelopment = process.env.NODE_ENV !== "production" && url.protocol === "http:" && loopback(url.hostname);
  if (url.protocol !== "https:" && !localDevelopment) throw new Error(`OIDC ${label} must use HTTPS.`);
  if (url.username || url.password) throw new Error(`OIDC ${label} must not contain credentials.`);
  const allowedHosts = providerAllowedHosts(context);
  if (process.env.NODE_ENV === "production" && allowedHosts.size === 0) {
    throw new Error(`${oidcConnectionPrefix(context)}PROVIDER_ALLOWED_HOSTS or OIDC_PROVIDER_ALLOWED_HOSTS is required in production.`);
  }
  if (allowedHosts.size > 0 && !allowedHosts.has(url.hostname.toLowerCase())) {
    throw new Error(`OIDC ${label} host is not allowlisted.`);
  }
  return url;
}

export function oidcSigningAlgorithms(context: TenantAuthContext): string[] {
  const configured: string[] = (oidcSetting(context, "SIGNING_ALGORITHMS") || "RS256,PS256,ES256")
    .split(",")
    .map((value: string) => value.trim())
    .filter((value: string) => Boolean(value));
  if (!configured.length || configured.some((value) => !supportedAlgorithms.has(value))) {
    throw new Error(`${oidcConnectionPrefix(context)}SIGNING_ALGORITHMS contains an unsupported algorithm.`);
  }
  return [...new Set(configured)];
}

export function oidcClientAuthMethod(context: TenantAuthContext) {
  const method = oidcSetting(context, "CLIENT_AUTH_METHOD") || "client_secret_basic";
  if (process.env.NODE_ENV === "production" && !supportedClientAuth.has(method)) {
    throw new Error("Production OIDC requires server-side client_secret_basic or client_secret_post authentication.");
  }
  if (![...supportedClientAuth, "none"].includes(method)) throw new Error("Unsupported OIDC client authentication method.");
  return method;
}

export function oidcConfigured(context: TenantAuthContext) {
  return Boolean(oidcSetting(context, "ISSUER_URL") && oidcSetting(context, "CLIENT_ID"));
}

export function oidcLabel(context: TenantAuthContext) {
  return oidcSetting(context, "PROVIDER_LABEL")
    || (context.oidcConnectionKey === "default" ? process.env.OIDC_PROVIDER_LABEL?.trim() : undefined)
    || "Enterprise SSO";
}

export async function getOidcDiscovery(context: TenantAuthContext) {
  const configuredIssuer = requiredOidcSetting(context, "ISSUER_URL");
  const issuer = configuredIssuer;
  assertProviderUrl(context, configuredIssuer, "issuer");
  const cached = discoveryCache.get(issuer);
  if (cached && cached.expires > Date.now()) return cached.value;

  const response = await fetch(`${issuer.replace(/\/$/u, "")}/.well-known/openid-configuration`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`OIDC discovery failed (${response.status}).`);

  const value = (await response.json()) as Discovery;
  if (!value.issuer || value.issuer !== issuer) throw new Error("OIDC discovery issuer mismatch.");
  for (const [label, endpoint] of [
    ["authorization endpoint", value.authorization_endpoint],
    ["token endpoint", value.token_endpoint],
    ["JWKS endpoint", value.jwks_uri],
  ] as const) {
    if (!endpoint) throw new Error(`OIDC discovery is missing ${label}.`);
    assertProviderUrl(context, endpoint, label);
  }

  if (!Array.isArray(value.response_types_supported) || !value.response_types_supported.includes("code")) {
    throw new Error("OIDC provider does not advertise Authorization Code support.");
  }
  if (!Array.isArray(value.code_challenge_methods_supported) || !value.code_challenge_methods_supported.includes("S256")) {
    throw new Error("OIDC provider does not advertise PKCE S256 support.");
  }

  const configuredAlgorithms = oidcSigningAlgorithms(context);
  const advertisedAlgorithms = value.id_token_signing_alg_values_supported ?? [];
  if (!advertisedAlgorithms.some((algorithm) => configuredAlgorithms.includes(algorithm))) {
    throw new Error("OIDC provider does not advertise an allowed ID-token signing algorithm.");
  }

  const clientAuthMethod = oidcClientAuthMethod(context);
  const advertisedAuthMethods = value.token_endpoint_auth_methods_supported ?? [];
  if (advertisedAuthMethods.length && !advertisedAuthMethods.includes(clientAuthMethod)) {
    throw new Error("OIDC provider does not advertise the configured token endpoint authentication method.");
  }

  discoveryCache.set(issuer, { value, expires: Date.now() + 5 * 60_000 });
  return value;
}
