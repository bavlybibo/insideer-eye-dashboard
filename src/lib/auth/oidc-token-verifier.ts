import "server-only";

import {
  verifyOidcIdToken,
  type OidcClaims,
  type OidcVerificationRequest,
} from "@/lib/auth/oidc-token-verifier-core";

export type { OidcClaims, OidcVerificationRequest };

/** Application-facing boundary for the qualified, lockfile-backed JOSE verifier. */
export interface OidcTokenVerifier {
  verify(request: OidcVerificationRequest): Promise<OidcClaims>;
}

export const oidcTokenVerifier: OidcTokenVerifier = {
  verify: verifyOidcIdToken,
};
