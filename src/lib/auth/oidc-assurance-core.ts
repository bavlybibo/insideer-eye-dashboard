import type { OidcClaims } from "@/lib/auth/oidc-token";
import type { AuthenticationAssurance, StepUpPurpose } from "@/types/auth";

function normalizedAmr(claims: OidcClaims) {
  const values = Array.isArray(claims.amr) ? claims.amr : typeof claims.amr === "string" ? [claims.amr] : [];
  return [...new Set(values.map((value) => String(value).trim().toLowerCase()).filter(Boolean))];
}

export function oidcAssuranceFromClaims(
  claims: OidcClaims,
  input: { allowedAmr: string; allowedAcr: string; purpose?: StepUpPurpose },
): AuthenticationAssurance {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (claims.auth_time !== undefined && (!Number.isFinite(claims.auth_time) || claims.auth_time > nowSeconds + 120)) {
    throw new Error("OIDC auth_time claim is invalid.");
  }
  const amr = normalizedAmr(claims);
  const allowedAmr = new Set(input.allowedAmr.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean));
  const allowedAcr = new Set(input.allowedAcr.split(",").map((value) => value.trim()).filter(Boolean));
  const acr = typeof claims.acr === "string" && claims.acr.trim() ? claims.acr.trim() : undefined;
  const mfa = amr.some((value) => allowedAmr.has(value)) || Boolean(acr && allowedAcr.has(acr));
  const authTimeVerified = claims.auth_time !== undefined;
  const authenticationSeconds = claims.auth_time ?? claims.iat ?? nowSeconds;
  if (input.purpose) {
    if (!mfa) throw new Error("Step-up authentication requires MFA evidence from the configured OIDC provider.");
    if (claims.auth_time === undefined) throw new Error("Step-up authentication requires an OIDC auth_time claim.");
    if (nowSeconds - claims.auth_time > 300) throw new Error("Step-up authentication was not recent enough.");
  }
  return {
    method: "oidc",
    authenticatedAt: new Date(authenticationSeconds * 1000).toISOString(),
    amr,
    ...(acr ? { acr } : {}),
    mfa,
    authTimeVerified,
    ...(input.purpose ? { stepUpPurpose: input.purpose } : {}),
  };
}
