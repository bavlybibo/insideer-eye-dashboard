import "server-only";

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

function base64Url(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function createEnrollmentToken() {
  const secret = base64Url(32);
  return { token: `ie_enroll_${secret}`, prefix: `ie_enroll_${secret.slice(0, 8)}` };
}

export function createAgentCredential() {
  const keyId = `key${randomBytes(12).toString("hex")}`;
  const secret = base64Url(32);
  const credential = `ie_agent_${keyId}.${secret}`;
  return { keyId, secret, credential, prefix: `ie_agent_${keyId}.${secret.slice(0, 6)}` };
}

export function parseAgentCredential(value: string) {
  const match = /^ie_agent_(key[0-9a-f]{24})\.([A-Za-z0-9_-]{24,})$/.exec(value);
  if (!match) return null;
  return { keyId: match[1], secret: match[2] };
}

export function hashOpaqueSecret(secret: string) {
  const salt = randomBytes(16);
  const digest = scryptSync(secret, salt, 64);
  return `scrypt$${salt.toString("base64url")}$${digest.toString("base64url")}`;
}

export function verifyOpaqueSecret(secret: string, encoded: string) {
  const [algorithm, saltEncoded, digestEncoded] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltEncoded || !digestEncoded) return false;
  try {
    const salt = Buffer.from(saltEncoded, "base64url");
    const expected = Buffer.from(digestEncoded, "base64url");
    const actual = scryptSync(secret, salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function redactAgentSecret(value: string) {
  if (value.length < 16) return "<redacted>";
  return `${value.slice(0, 10)}…<redacted>`;
}
