import "server-only";

import {
  TRUSTED_PROXY_SECRET_HEADER,
  trustedProxyBoundarySatisfied,
} from "@/lib/security/trusted-proxy-core";

export { TRUSTED_PROXY_SECRET_HEADER };

export function trustedProxyHeaders(headers: Pick<Headers, "get">) {
  return trustedProxyBoundarySatisfied(headers, {
    enabled: process.env.TRUST_PROXY === "true",
    networkBoundaryDeclared: process.env.TRUST_PROXY_NETWORK_BOUNDARY === "enforced",
    expectedSharedSecret: process.env.TRUST_PROXY_SHARED_SECRET,
    previousSharedSecret: process.env.TRUST_PROXY_PREVIOUS_SHARED_SECRET,
    previousSecretExpiresAt: process.env.TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT,
  });
}
