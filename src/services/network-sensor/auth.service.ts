import "server-only";
import { authorizeTarget } from "@/services/iam/authorization.service";
import { networkFailure } from "@/lib/network-sensor/errors";
import { networkCredentialMatches, networkIdentityFor, parseNetworkCredentialToken } from "@/lib/network-sensor/credentials";
import type { NetworkSensorRepository } from "@/repositories/network-sensor.repository";
import type { NetworkCredential, NetworkMachinePermission } from "@/types/network-sensor";

export type NetworkAuthorizer = typeof authorizeTarget;
export async function authorizeNetworkMachine(credential: NetworkCredential, permission: NetworkMachinePermission, authorize: NetworkAuthorizer = authorizeTarget) {
  const decision = await authorize({
    principal: { kind: "SERVICE", expectedPrincipalId: credential.principalId }, permission,
    scope: credential, resourceScope: credential, context: { interactive: false, authenticationMethod: "service" },
  });
  if (decision.effect !== "ALLOW" || decision.principalKind !== "SERVICE" || decision.principalId !== credential.principalId) networkFailure("PERMISSION_DENIED", 403, "Sensor SERVICE authorization is required.");
  // Target IAM permission is necessary but never sufficient: credential lookup
  // binds the exact scope/provider/principal/sensor resource independently.
  return decision;
}
export async function authenticateNetworkRequest(request: Request, repository: NetworkSensorRepository, permission: NetworkMachinePermission, now = new Date(), authorize: NetworkAuthorizer = authorizeTarget) {
  if (request.headers.has("cookie")) networkFailure("AUTHENTICATION_FAILED", 401, "Interactive sessions are not producer credentials.");
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ie_ns_v1.")) networkFailure("AUTHENTICATION_FAILED", 401, "A sensor SERVICE credential is required.");
  const parsed = parseNetworkCredentialToken(header.slice(7));
  const credential = await repository.transaction(parsed.locator, async (unit) => unit.getCredential(parsed.locator.sensorId, parsed.locator.keyId));
  if (!credential || !networkCredentialMatches(credential, parsed.secret, now, "INGEST") || credential.sensorId !== parsed.locator.sensorId || credential.keyId !== parsed.locator.keyId || credential.tenantId !== parsed.locator.tenantId || credential.organizationId !== parsed.locator.organizationId || credential.environmentId !== parsed.locator.environmentId) networkFailure("AUTHENTICATION_FAILED", 401, "Invalid or expired sensor credential.");
  await authorizeNetworkMachine(credential, permission, authorize);
  return { identity: networkIdentityFor(credential), credential, tokenSecret: parsed.secret, permission };
}
