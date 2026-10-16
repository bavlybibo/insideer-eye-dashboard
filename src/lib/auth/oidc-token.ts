import "server-only";

import {
  constants,
  createHash,
  createPublicKey,
  verify as verifySignature,
  type JsonWebKey as NodeJsonWebKey,
} from "node:crypto";

export type OidcClaims = Record<string, unknown> & {
  iss: string;
  sub: string;
  aud: string | string[];
  azp?: string;
  exp: number;
  iat?: number;
  auth_time?: number;
  amr?: string[] | string;
  acr?: string;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
  groups?: unknown;
  department?: string;
  locale?: string;
  zoneinfo?: string;
};

type OidcJwk = NodeJsonWebKey & { alg?: string; kid?: string };

let jwksCache: { value: { keys: OidcJwk[] }; expires: number; uri: string } | null = null;

function hashText(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function getJwks(uri: string) {
  if (jwksCache && jwksCache.uri === uri && jwksCache.expires > Date.now()) {
    return jwksCache.value;
  }
  const response = await fetch(uri, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`OIDC JWKS fetch failed (${response.status}).`);

  const value = (await response.json()) as { keys: OidcJwk[] };
  if (!Array.isArray(value.keys) || value.keys.length === 0) {
    throw new Error("OIDC JWKS response did not contain signing keys.");
  }
  jwksCache = { value, uri, expires: Date.now() + 5 * 60_000 };
  return value;
}

function decodePart<T>(part: string): T {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as T;
}

function verifyJwtSignature(
  algorithm: string,
  key: ReturnType<typeof createPublicKey>,
  data: Buffer,
  signature: Buffer,
) {
  if (algorithm === "RS256") {
    return verifySignature("RSA-SHA256", data, key, signature);
  }
  if (algorithm === "PS256") {
    return verifySignature(
      "RSA-SHA256",
      data,
      { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 },
      signature,
    );
  }
  return verifySignature(
    "sha256",
    data,
    { key, dsaEncoding: "ieee-p1363" },
    signature,
  );
}

export async function verifyOidcIdToken(
  token: string,
  expectedNonceHash: string,
  jwksUri: string,
  expected: { issuer: string; clientId: string; allowedAlgorithms: string[] },
): Promise<OidcClaims> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed OIDC ID token.");

  const header = decodePart<{ alg: string; kid?: string }>(parts[0]);
  const claims = decodePart<OidcClaims>(parts[1]);
  if (!["RS256", "PS256", "ES256"].includes(header.alg) || !expected.allowedAlgorithms.includes(header.alg)) {
    throw new Error("Unsupported or disallowed OIDC signing algorithm.");
  }

  const jwks = await getJwks(jwksUri);
  const exact = jwks.keys.find(
    (key) => (!header.kid || key.kid === header.kid) && (!key.alg || key.alg === header.alg),
  );
  const jwk = exact ?? jwks.keys.find((key) => !header.kid || key.kid === header.kid);
  if (!jwk) throw new Error("OIDC signing key not found.");

  const key = createPublicKey({ key: jwk, format: "jwk" });
  const signatureOk = verifyJwtSignature(
    header.alg,
    key,
    Buffer.from(`${parts[0]}.${parts[1]}`),
    Buffer.from(parts[2], "base64url"),
  );
  if (!signatureOk) throw new Error("OIDC ID token signature validation failed.");

  if (
    typeof claims.iss !== "string" ||
    typeof claims.sub !== "string" ||
    !(typeof claims.aud === "string" || Array.isArray(claims.aud)) ||
    (Array.isArray(claims.aud) && claims.aud.some((value) => typeof value !== "string")) ||
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp)
  ) {
    throw new Error("OIDC ID token is missing required claims.");
  }

  const now = Math.floor(Date.now() / 1000);
  const clientId = expected.clientId;
  const issuer = expected.issuer.replace(/\/$/u, "");
  if (claims.iss.replace(/\/$/u, "") !== issuer) {
    throw new Error("OIDC issuer validation failed.");
  }

  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(clientId)) throw new Error("OIDC audience validation failed.");
  if (audiences.length > 1 && claims.azp !== clientId) {
    throw new Error("OIDC authorized-party validation failed.");
  }
  if (claims.exp <= now - 30) throw new Error("OIDC ID token expired.");
  if (claims.iat && claims.iat > now + 120) {
    throw new Error("OIDC ID token issued in the future.");
  }
  if (!claims.nonce || hashText(claims.nonce) !== expectedNonceHash) {
    throw new Error("OIDC nonce validation failed.");
  }
  return claims;
}
