import { createHash, timingSafeEqual } from "node:crypto";

function constantTimeEqualText(left: string, right: string) {
  const leftDigest = createHash("sha256").update(left).digest();
  const rightDigest = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

export const TRUSTED_PROXY_SECRET_HEADER = "x-insideer-proxy-secret";

export type TrustedProxyBoundaryOptions = {
  enabled: boolean;
  networkBoundaryDeclared: boolean;
  expectedSharedSecret?: string;
  previousSharedSecret?: string;
  previousSecretExpiresAt?: string;
  nowMs?: number;
};

function usableSecret(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length >= 32 ? trimmed : null;
}

/**
 * Application-side half of the trusted-ingress boundary.
 *
 * A current hop secret is mandatory. One previous secret may overlap only until an explicit
 * expiration timestamp, enabling bounded rotation without a permanent dual-key trust state.
 * This still does not prove firewall/source-network enforcement; that remains integration evidence.
 */
export function trustedProxyBoundarySatisfied(
  headers: Pick<Headers, "get">,
  options: TrustedProxyBoundaryOptions,
) {
  if (!options.enabled || !options.networkBoundaryDeclared) return false;
  const current = usableSecret(options.expectedSharedSecret);
  const supplied = headers.get(TRUSTED_PROXY_SECRET_HEADER)?.trim();
  if (!current || !supplied) return false;
  if (constantTimeEqualText(current, supplied)) return true;

  const previous = usableSecret(options.previousSharedSecret);
  const expiryMs = options.previousSecretExpiresAt ? Date.parse(options.previousSecretExpiresAt) : Number.NaN;
  const nowMs = options.nowMs ?? Date.now();
  if (!previous || !Number.isFinite(expiryMs) || expiryMs <= nowMs) return false;
  return constantTimeEqualText(previous, supplied);
}
