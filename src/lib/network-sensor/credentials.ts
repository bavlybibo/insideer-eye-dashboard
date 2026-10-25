import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { networkFailure } from "@/lib/network-sensor/errors";
import type { NetworkCredential, NetworkIdentity, NetworkSensorRegistration } from "@/types/network-sensor";

const locatorSchema = z.strictObject({ tenantId: z.string().min(1).max(160), organizationId: z.string().min(1).max(160), environmentId: z.string().min(1).max(160), sensorId: z.string().min(8).max(200), keyId: z.string().regex(/^nsk_[a-f0-9]{32}$/) });
export function parseNetworkCredentialToken(token: string) {
  if (token.length > 2048) return networkFailure("AUTHENTICATION_FAILED", 401, "Invalid sensor credential.");
  const match = /^ie_ns_v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return networkFailure("AUTHENTICATION_FAILED", 401, "Invalid sensor credential.");
  try {
    const locator = locatorSchema.parse(JSON.parse(Buffer.from(match[1], "base64url").toString("utf8")));
    if (Object.values(locator).some((value) => value.includes("\0"))) throw new Error("Invalid storage identity");
    return { locator, secret: match[2] };
  } catch { return networkFailure("AUTHENTICATION_FAILED", 401, "Invalid sensor credential."); }
}
export function networkCredentialMatches(credential: NetworkCredential, secret: string, now: Date, expected: "BOOTSTRAP" | "INGEST") {
  const issued = Date.parse(credential.issuedAt), expires = Date.parse(credential.expiresAt);
  const revoked = credential.revokedAt ? Date.parse(credential.revokedAt) : null;
  if (credential.state !== "ACTIVE" || credential.provider !== "independent_network_sensor" || !Number.isFinite(issued) || !Number.isFinite(expires) || issued > now.getTime() || expires <= now.getTime() || (revoked !== null && (!Number.isFinite(revoked) || revoked <= now.getTime()))) return false;
  if (expected === "BOOTSTRAP" ? credential.kind !== "BOOTSTRAP" || Boolean(credential.consumedAt) : !["ACTIVE", "ROTATION_PENDING"].includes(credential.kind)) return false;
  if (credential.kind === "ROTATION_PENDING" && (!credential.overlapEndsAt || !Number.isFinite(Date.parse(credential.overlapEndsAt)) || Date.parse(credential.overlapEndsAt) <= now.getTime())) return false;
  if (!/^[a-f0-9]{64}$/.test(credential.secretHash)) return false;
  return timingSafeEqual(Buffer.from(credential.secretHash, "hex"), createHash("sha256").update(secret).digest());
}
export function issueNetworkCredential(sensor: NetworkSensorRegistration, kind: NetworkCredential["kind"], now: Date, ttlSeconds: number, rotationNumber = 0) {
  const maximum = kind === "BOOTSTRAP" ? 600 : 7_776_000;
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > maximum) networkFailure("MALFORMED", 400, "Credential TTL is outside its bound.");
  const secret = randomBytes(32).toString("base64url");
  const keyId = `nsk_${randomUUID().replaceAll("-", "")}`;
  const locator = { tenantId: sensor.tenantId, organizationId: sensor.organizationId, environmentId: sensor.environmentId, sensorId: sensor.sensorId, keyId };
  const credential: NetworkCredential = { ...sensor, id: `nsc_${randomUUID()}`, keyId, kind, secretHash: createHash("sha256").update(secret).digest("hex"), issuedAt: now.toISOString(), expiresAt: new Date(now.getTime() + ttlSeconds * 1000).toISOString(), rotationNumber };
  return { credential, token: `ie_ns_v1.${Buffer.from(JSON.stringify(locator)).toString("base64url")}.${secret}` };
}
export function networkIdentityFor(credential: NetworkCredential): NetworkIdentity {
  return { tenantId: credential.tenantId, organizationId: credential.organizationId, environmentId: credential.environmentId,
    sensorId: credential.sensorId, provider: credential.provider, sensorVersion: credential.sensorVersion,
    principalId: credential.principalId, credentialId: credential.id };
}
