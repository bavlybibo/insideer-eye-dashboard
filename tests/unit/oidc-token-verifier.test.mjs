import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { exportJWK, generateKeyPair, SignJWT } from "jose";

import { verifyOidcIdToken } from "../../src/lib/auth/oidc-token-verifier-core.ts";

const issuer = "https://issuer.qualification.invalid";
const clientId = "insideer-eye-qualification";
const nonce = "qualification-nonce";
const nonceHash = createHash("sha256").update(nonce).digest("hex");
const nowSeconds = 2_000_000_000;
const now = new Date(nowSeconds * 1000);
const rsa = await generateKeyPair("RS256", { extractable: true });
const pss = await generateKeyPair("PS256", { extractable: true });
const rsa384 = await generateKeyPair("RS384", { extractable: true });
const ec = await generateKeyPair("ES256", { extractable: true });
const wrongRsa = await generateKeyPair("RS256", { extractable: true });

async function publicJwk(publicKey, kid) {
  return { ...(await exportJWK(publicKey)), kid, use: "sig", key_ops: ["verify"] };
}

const rsaJwk = await publicJwk(rsa.publicKey, "rsa-qualification");
const pssJwk = await publicJwk(pss.publicKey, "pss-qualification");
const ecJwk = await publicJwk(ec.publicKey, "ec-qualification");
const wrongRsaJwk = await publicJwk(wrongRsa.publicKey, "rsa-qualification");

function jwksFetch(keys = [rsaJwk, pssJwk, ecJwk]) {
  return async () => new Response(JSON.stringify({ keys }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function request(token, overrides = {}) {
  return {
    token,
    expectedNonceHash: nonceHash,
    jwksUri: "https://issuer.qualification.invalid/jwks",
    expected: {
      issuer,
      clientId,
      allowedAlgorithms: ["RS256", "PS256", "ES256"],
    },
    ...overrides,
  };
}

async function signedToken(claimOverrides = {}, options = {}) {
  const algorithm = options.algorithm ?? "RS256";
  const defaultKey = algorithm === "ES256"
    ? ec.privateKey
    : algorithm === "PS256"
      ? pss.privateKey
      : algorithm === "RS384"
        ? rsa384.privateKey
        : rsa.privateKey;
  const key = options.key ?? defaultKey;
  const kid = options.kid ?? (algorithm === "ES256"
    ? "ec-qualification"
    : algorithm === "PS256"
      ? "pss-qualification"
      : "rsa-qualification");
  const claims = {
    iss: issuer,
    sub: "subject-a",
    aud: clientId,
    exp: nowSeconds + 300,
    iat: nowSeconds,
    nonce,
    email: "same-profile@qualification.invalid",
    email_verified: true,
    ...claimOverrides,
  };
  return new SignJWT(claims).setProtectedHeader({ alg: algorithm, kid }).sign(key);
}

async function accepted(token, overrides = {}) {
  return verifyOidcIdToken(request(token, overrides.request), {
    fetch: overrides.fetch ?? jwksFetch(),
    now,
  });
}

test("OIDC verifier accepts exact issuer, audience, nonce, subject, time, and supported signatures", async () => {
  for (const algorithm of ["RS256", "PS256", "ES256"]) {
    const claims = await accepted(await signedToken({}, { algorithm }));
    assert.equal(claims.iss, issuer);
    assert.equal(claims.sub, "subject-a");
  }
});

test("OIDC verifier rejects issuer, subject, audience, azp, and time confusion", async () => {
  const cases = [
    [{ iss: `${issuer}/other` }, /unexpected "iss"/u],
    [{ iss: "https://other-issuer.qualification.invalid", sub: "subject-a" }, /unexpected "iss"/u],
    [{ sub: "" }, /required claims/u],
    [{ aud: "other-client" }, /unexpected "aud"/u],
    [{ aud: [clientId, "other-client"] }, /authorized-party/u],
    [{ aud: [clientId, "other-client"], azp: "other-client" }, /authorized-party/u],
    [{ exp: nowSeconds - 60 }, /timestamp check failed/u],
    [{ nbf: nowSeconds + 60 }, /"nbf" claim timestamp check failed/u],
    [{ iat: nowSeconds + 180 }, /issued in the future/u],
  ];
  for (const [claims, message] of cases) {
    await assert.rejects(accepted(await signedToken(claims)), message);
  }
});

test("OIDC verifier rejects missing and wrong nonce", async () => {
  const missing = await signedToken({ nonce: undefined });
  await assert.rejects(accepted(missing), /required "nonce"/u);
  await assert.rejects(accepted(await signedToken({ nonce: "wrong" })), /nonce validation/u);
});

test("OIDC verifier rejects unsupported, unsigned, malformed, and invalidly signed tokens", async () => {
  const unsupported = await signedToken({}, { algorithm: "RS384" });
  await assert.rejects(accepted(unsupported), /not allowed/u);

  const unsignedHeader = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const unsignedClaims = Buffer.from(JSON.stringify({
    iss: issuer, sub: "subject-a", aud: clientId, exp: nowSeconds + 300, nonce,
  })).toString("base64url");
  await assert.rejects(accepted(`${unsignedHeader}.${unsignedClaims}.`), /not allowed|signature/u);
  await assert.rejects(accepted("not-a-jwt"), /Invalid Compact JWS/u);

  const wrongSignature = await signedToken({}, { key: wrongRsa.privateKey });
  await assert.rejects(accepted(wrongSignature), /signature verification failed/u);
});

test("OIDC verifier rejects unknown key IDs and malformed JWKS", async () => {
  await assert.rejects(accepted(await signedToken({}, { kid: "unknown" })), /no applicable key/u);
  await assert.rejects(
    accepted(await signedToken(), { fetch: jwksFetch([]) }),
    /JSON Web Key Set malformed|no applicable key/u,
  );
  await assert.rejects(
    accepted(await signedToken(), {
      fetch: async () => new Response("not-json", { status: 200, headers: { "content-type": "application/json" } }),
    }),
    /JSON|parse/u,
  );
});

test("OIDC role, group, and unknown claims remain non-authoritative identity facts", async () => {
  const claims = await accepted(await signedToken({
    role: "super_admin",
    groups: ["forged-admins"],
    unknown_claim: { nested: true },
  }));
  assert.equal(claims.role, "super_admin");
  assert.deepEqual(claims.groups, ["forged-admins"]);
  assert.deepEqual(claims.unknown_claim, { nested: true });
});

test("OIDC verifier requires only the explicitly configured algorithm set", async () => {
  const token = await signedToken({}, { algorithm: "ES256" });
  await assert.rejects(
    accepted(token, {
      request: {
        expected: { issuer, clientId, allowedAlgorithms: ["RS256"] },
      },
    }),
    /not allowed/u,
  );
  await assert.rejects(
    verifyOidcIdToken(request(token, {
      expected: { issuer, clientId, allowedAlgorithms: ["HS256"] },
    }), { fetch: jwksFetch(), now }),
    /Unsupported or disallowed/u,
  );
});

test("OIDC verifier accepts a correct multi-audience authorized party", async () => {
  const claims = await accepted(await signedToken({ aud: [clientId, "api"], azp: clientId }));
  assert.deepEqual(claims.aud, [clientId, "api"]);
  assert.equal(claims.azp, clientId);
});

test("OIDC verifier rejects a bad expected nonce digest without leaking comparison details", async () => {
  await assert.rejects(
    accepted(await signedToken(), { request: { expectedNonceHash: "bad" } }),
    /nonce validation/u,
  );
});

test("OIDC verifier rejects a key substitution with the same kid", async () => {
  await assert.rejects(
    accepted(await signedToken(), { fetch: jwksFetch([wrongRsaJwk]) }),
    /signature verification failed/u,
  );
});
