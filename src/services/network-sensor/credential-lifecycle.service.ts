import "server-only";
import { networkFailure } from "@/lib/network-sensor/errors";
import { issueNetworkCredential, networkCredentialMatches, parseNetworkCredentialToken } from "@/lib/network-sensor/credentials";
import { authorizeNetworkMachine, type NetworkAuthorizer } from "@/services/network-sensor/auth.service";
import type { NetworkSensorRepository } from "@/repositories/network-sensor.repository";
import type { NetworkCredential } from "@/types/network-sensor";

export async function enrollNetworkSensor(repository: NetworkSensorRepository, bootstrapToken: string, sensorVersion: string, now: Date, authorize: NetworkAuthorizer) {
  const parsed = parseNetworkCredentialToken(bootstrapToken);
  const candidate = await repository.transaction(parsed.locator, async (unit) => unit.getCredential(parsed.locator.sensorId, parsed.locator.keyId));
  if (!candidate || !networkCredentialMatches(candidate, parsed.secret, now, "BOOTSTRAP")) networkFailure("AUTHENTICATION_FAILED", 401, "A current one-use sensor bootstrap is required.");
  await authorizeNetworkMachine(candidate, "network.observations.ingest", authorize);
  await authorizeNetworkMachine(candidate, "network.sensor.heartbeat", authorize);
  return repository.transaction(parsed.locator, async (unit) => {
    const bootstrap = await unit.getCredential(parsed.locator.sensorId, parsed.locator.keyId);
    if (!bootstrap || !networkCredentialMatches(bootstrap, parsed.secret, now, "BOOTSTRAP") || bootstrap.sensorVersion !== sensorVersion) networkFailure("AUTHENTICATION_FAILED", 401, "A current one-use sensor bootstrap is required.");
    const issued = issueNetworkCredential(bootstrap, "ACTIVE", now, 86_400);
    await unit.saveCredential({ ...bootstrap, consumedAt: now.toISOString(), revokedAt: now.toISOString() });
    await unit.saveCredential(issued.credential);
    await unit.audit(bootstrap.sensorId, "network.credential.enrolled", bootstrap.principalId, issued.credential.id, now.toISOString());
    return { token: issued.token, expiresAt: issued.credential.expiresAt, sensorId: bootstrap.sensorId, tokenShownOnce: true };
  });
}

export async function stageNetworkCredentialRotation(repository: NetworkSensorRepository, current: NetworkCredential, currentSecret: string, now: Date, ttlSeconds: number, authorize: NetworkAuthorizer) {
  const candidate = await repository.transaction(current, async (unit) => unit.getCredential(current.sensorId, current.keyId));
  if (!candidate || candidate.id !== current.id || !networkCredentialMatches(candidate, currentSecret, now, "INGEST")) networkFailure("AUTHENTICATION_FAILED", 401, "Current credential proof is required.");
  await authorizeNetworkMachine(candidate, "network.sensor.heartbeat", authorize);
  return repository.transaction(candidate, async (unit) => {
    const active = await unit.getCredential(current.sensorId, current.keyId);
    if (!active || active.id !== current.id || active.kind !== "ACTIVE" || !networkCredentialMatches(active, currentSecret, now, "INGEST")) networkFailure("AUTHENTICATION_FAILED", 401, "Current credential cannot rotate.");
    if (await unit.hasPendingRotation(active.sensorId, active.id, now.toISOString())) networkFailure("PERMANENT_REJECTION", 409, "A bounded replacement is already pending.");
    const issued = issueNetworkCredential(active, "ROTATION_PENDING", now, ttlSeconds, active.rotationNumber + 1);
    const overlap = new Date(Math.min(now.getTime() + 300_000, Date.parse(issued.credential.expiresAt))).toISOString();
    issued.credential.replacesCredentialId = active.id;
    issued.credential.overlapEndsAt = overlap;
    await unit.saveCredential(issued.credential);
    await unit.audit(active.sensorId, "network.credential.rotation_staged", active.principalId, issued.credential.id, now.toISOString());
    return { token: issued.token, expiresAt: issued.credential.expiresAt, overlapEndsAt: overlap, tokenShownOnce: true };
  });
}

export async function acknowledgeNetworkCredentialRotation(repository: NetworkSensorRepository, credential: NetworkCredential, secret: string, now: Date, authorize?: NetworkAuthorizer) {
  const candidate = await repository.transaction(credential, async (unit) => unit.getCredential(credential.sensorId, credential.keyId));
  if (!candidate || candidate.id !== credential.id || !networkCredentialMatches(candidate, secret, now, "INGEST")) networkFailure("AUTHENTICATION_FAILED", 401, "Replacement credential proof is required.");
  await authorizeNetworkMachine(candidate, "network.sensor.heartbeat", authorize);
  return repository.transaction(candidate, async (unit) => {
    const pending = await unit.getCredential(credential.sensorId, credential.keyId);
    if (!pending || pending.kind !== "ROTATION_PENDING" || !pending.replacesCredentialId || !networkCredentialMatches(pending, secret, now, "INGEST")) networkFailure("AUTHENTICATION_FAILED", 401, "No authenticated staged rotation exists.");
    await unit.revokeCredential(pending.sensorId, pending.replacesCredentialId, now.toISOString());
    await unit.saveCredential({ ...pending, kind: "ACTIVE", replacesCredentialId: undefined, overlapEndsAt: undefined });
    await unit.audit(pending.sensorId, "network.credential.rotation_acknowledged", pending.principalId, pending.id, now.toISOString());
  });
}
