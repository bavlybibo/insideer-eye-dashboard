import { createHash, timingSafeEqual } from "node:crypto";

import {
  createRemoteJWKSet,
  customFetch,
  jwtVerify,
  type FetchImplementation,
  type JWSAlgorithm,
} from "jose";

const SUPPORTED_ALGORITHMS = new Set<JWSAlgorithm>(["RS256", "PS256", "ES256"]);
const remoteKeySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export type OidcClaims = Record<string, unknown> & {
  iss: string;
  sub: string;
  aud: string | string[];
  azp?: string;
  exp: number;
  nbf?: number;
  iat?: number;
  auth_time?: number;
  amr?: string[] | string;
  acr?: string;
  nonce: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
  groups?: unknown;
  department?: string;
  locale?: string;
  zoneinfo?: string;
};

export type OidcVerificationRequest = {
  token: string;
  expectedNonceHash: string;
  jwksUri: string;
  expected: { issuer: string; clientId: string; allowedAlgorithms: string[] };
};

function sha256(value: string) {
  return createHash("sha256").update(value).digest();
}

function nonceMatches(nonce: string, expectedHash: string) {
  if (!/^[a-f0-9]{64}$/u.test(expectedHash)) return false;
  return timingSafeEqual(sha256(nonce), Buffer.from(expectedHash, "hex"));
}

function signingAlgorithms(values: string[]): JWSAlgorithm[] {
  const algorithms = [...new Set(values)];
  if (!algorithms.length || algorithms.some((value) => !SUPPORTED_ALGORITHMS.has(value as JWSAlgorithm))) {
    throw new Error("Unsupported or disallowed OIDC signing algorithm.");
  }
  return algorithms as JWSAlgorithm[];
}

function remoteKeySet(uri: string, fetchImplementation?: FetchImplementation) {
  const url = new URL(uri);
  if (fetchImplementation) {
    return createRemoteJWKSet(url, {
      timeoutDuration: 8_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 5 * 60_000,
      [customFetch]: fetchImplementation,
    });
  }
  const cached = remoteKeySets.get(url.href);
  if (cached) return cached;
  const created = createRemoteJWKSet(url, {
    timeoutDuration: 8_000,
    cooldownDuration: 30_000,
    cacheMaxAge: 5 * 60_000,
    headers: { accept: "application/json" },
  });
  remoteKeySets.set(url.href, created);
  return created;
}

export async function verifyOidcIdToken(
  request: OidcVerificationRequest,
  options: { fetch?: FetchImplementation; now?: Date } = {},
): Promise<OidcClaims> {
  const algorithms = signingAlgorithms(request.expected.allowedAlgorithms);
  const { payload } = await jwtVerify(request.token, remoteKeySet(request.jwksUri, options.fetch), {
    issuer: request.expected.issuer,
    audience: request.expected.clientId,
    algorithms,
    requiredClaims: ["iss", "sub", "aud", "exp", "nonce"],
    clockTolerance: 30,
    ...(options.now ? { currentDate: options.now } : {}),
  });

  if (
    typeof payload.iss !== "string" ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.sub.length > 255 ||
    !/^[\x20-\x7E]+$/u.test(payload.sub) ||
    !(typeof payload.aud === "string" || Array.isArray(payload.aud)) ||
    (Array.isArray(payload.aud) && (!payload.aud.length || payload.aud.some((value) => typeof value !== "string"))) ||
    typeof payload.exp !== "number" ||
    !Number.isFinite(payload.exp) ||
    typeof payload.nonce !== "string" ||
    !payload.nonce
  ) {
    throw new Error("OIDC ID token is missing or has invalid required claims.");
  }

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (audiences.length > 1 && payload.azp !== request.expected.clientId) {
    throw new Error("OIDC authorized-party validation failed.");
  }
  if (payload.azp !== undefined && payload.azp !== request.expected.clientId) {
    throw new Error("OIDC authorized-party validation failed.");
  }
  if (payload.iat !== undefined && (typeof payload.iat !== "number" || !Number.isFinite(payload.iat))) {
    throw new Error("OIDC issued-at claim is invalid.");
  }
  const now = Math.floor((options.now?.getTime() ?? Date.now()) / 1000);
  if (payload.iat !== undefined && payload.iat > now + 120) {
    throw new Error("OIDC ID token was issued in the future.");
  }
  if (!nonceMatches(payload.nonce, request.expectedNonceHash)) {
    throw new Error("OIDC nonce validation failed.");
  }

  return payload as OidcClaims;
}
