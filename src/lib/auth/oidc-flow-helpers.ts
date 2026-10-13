import { oidcClientAuthMethod, oidcConnectionPrefix, oidcSetting, requiredOidcSetting } from "@/lib/auth/oidc-provider";
import type { OidcClaims } from "@/lib/auth/oidc-token-verifier";
import type { TenantAuthContext } from "@/lib/auth/tenant-context";
import type { UserRole } from "@/types/user";

function isUserRole(value: unknown): value is UserRole {
  return (
    value === "super_admin" ||
    value === "it_admin" ||
    value === "soc_analyst" ||
    value === "it_operator" ||
    value === "employee"
  );
}

export function roleFromOidcClaims(context: TenantAuthContext, claims: OidcClaims): UserRole {
  const fallbackSetting = oidcSetting(context, "DEFAULT_ROLE");
  const fallback = isUserRole(fallbackSetting) ? fallbackSetting : "employee";
  const claimName = oidcSetting(context, "GROUPS_CLAIM") || "groups";
  const groups = Array.isArray(claims[claimName]) ? claims[claimName] : [];
  const mapping: Record<string, UserRole> = {};
  try {
    const parsed: unknown = JSON.parse(oidcSetting(context, "ROLE_MAP_JSON") || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Role map must be an object.");
    for (const [group, role] of Object.entries(parsed)) {
      if (isUserRole(role)) mapping[group] = role;
    }
  } catch {
    throw new Error(`${oidcConnectionPrefix(context)}ROLE_MAP_JSON is invalid JSON.`);
  }
  const mappedRoles = [
    ...new Set(
      groups
        .map(String)
        .map((group) => mapping[group])
        .filter(isUserRole),
    ),
  ];
  if (mappedRoles.length > 1) throw new Error("OIDC group mapping is ambiguous for this identity.");
  return mappedRoles[0] ?? fallback;
}

export function oidcEmailAllowed(context: TenantAuthContext, email: string) {
  const domains = (oidcSetting(context, "ALLOWED_EMAIL_DOMAINS") || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return !domains.length || domains.includes(email.split("@")[1]?.toLowerCase() || "");
}

export function oidcTokenRequestHeaders(context: TenantAuthContext, body: URLSearchParams) {
  const headers = new Headers({ accept: "application/json", "content-type": "application/x-www-form-urlencoded" });
  const method = oidcClientAuthMethod(context);
  const secret = oidcSetting(context, "CLIENT_SECRET");
  if (method === "client_secret_basic") {
    if (!secret) throw new Error(`${oidcConnectionPrefix(context)}CLIENT_SECRET is required for client_secret_basic.`);
    const credentials = Buffer.from(`${requiredOidcSetting(context, "CLIENT_ID")}:${secret}`).toString("base64");
    headers.set("authorization", `Basic ${credentials}`);
  } else if (method === "client_secret_post") {
    if (!secret) throw new Error(`${oidcConnectionPrefix(context)}CLIENT_SECRET is required for client_secret_post.`);
    body.set("client_secret", secret);
  } else if (method !== "none") {
    throw new Error("Unsupported OIDC client authentication method.");
  }
  return headers;
}
