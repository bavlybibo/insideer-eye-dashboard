import "server-only";
import { z } from "zod";
import { authorizeApi } from "@/lib/api/auth";
import { authorizeTarget } from "@/services/iam/authorization.service";
import { networkRetentionSchema } from "@/lib/network-sensor/retention";
import { issueNetworkCredential } from "@/lib/network-sensor/credentials";
import { networkFailure } from "@/lib/network-sensor/errors";
import { networkSensorConfiguration } from "@/lib/network-sensor/config";
import { postgresNetworkSensorRepository } from "@/repositories/network-sensor/postgres.repository";
import type { NetworkSensorRepository } from "@/repositories/network-sensor.repository";
import type { NetworkSensorRegistration } from "@/types/network-sensor";

const classes = ["normalized_observation", "flow_summary", "dns_metadata", "tls_metadata", "passive_asset", "detection", "sensor_health", "correlation"] as const;
const registrationSchema = z.strictObject({
  sensorId: z.string().min(8).max(200), sensorVersion: z.literal("0.1.0"), principalId: z.string().min(1).max(200),
  retention: z.partialRecord(z.enum(classes), networkRetentionSchema), maximumRequestsPerMinute: z.number().int().min(1).max(600),
}).refine((value) => !value.sensorId.includes("\0") && !value.principalId.includes("\0"));

// Internal operator seam, not a new /network UI action or production provisioner.
// Existing IAM administration owns SERVICE principal/membership/role creation.
export async function provisionNetworkSensor(request: Request, input: unknown, dependencies = {
  authorizeOperator: authorizeApi, authorizeMachine: authorizeTarget,
  repository: postgresNetworkSensorRepository as NetworkSensorRepository,
  configuration: networkSensorConfiguration, now: () => new Date(),
}) {
  if (!dependencies.configuration().enabled) networkFailure("PROVIDER_UNAVAILABLE", 503, "Network provisioning is disabled.");
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) networkFailure("MALFORMED", 400, "Invalid bounded sensor registration.");
  const operator = await dependencies.authorizeOperator("network.sensor.manage", request);
  if (!operator.ok || operator.principalType !== "user") networkFailure("PERMISSION_DENIED", 403, "Authorized Network operator is required.");
  for (const permission of ["service_accounts.manage", "retention.manage"] as const) {
    const authorization = await dependencies.authorizeOperator(permission, request);
    if (!authorization.ok || authorization.principalType !== "user" || authorization.user.id !== operator.user.id || authorization.scope.tenantId !== operator.scope.tenantId || authorization.scope.organizationId !== operator.scope.organizationId || authorization.scope.environmentId !== operator.scope.environmentId) networkFailure("PERMISSION_DENIED", 403, "SERVICE and retention administration are required.");
  }
  for (const permission of ["network.observations.ingest", "network.sensor.heartbeat"] as const) {
    const decision = await dependencies.authorizeMachine({ principal: { kind: "SERVICE", expectedPrincipalId: parsed.data.principalId },
      permission, scope: operator.scope, resourceScope: operator.scope, context: { interactive: false, authenticationMethod: "service" } });
    if (decision.effect !== "ALLOW" || decision.principalKind !== "SERVICE" || decision.principalId !== parsed.data.principalId) networkFailure("PERMISSION_DENIED", 403, "Existing scoped SERVICE membership and both least-privilege grants are required.");
  }
  const now = dependencies.now();
  const sensor: NetworkSensorRegistration = { ...operator.scope, ...parsed.data, provider: "independent_network_sensor", state: "ACTIVE" };
  return dependencies.repository.transaction(operator.scope, async (unit) => {
    if (await unit.getSensor(sensor.sensorId)) networkFailure("PERMANENT_REJECTION", 409, "Sensor identity already exists; no scope/principal rebinding is allowed.");
    const bootstrap = issueNetworkCredential(sensor, "BOOTSTRAP", now, 600);
    await unit.saveSensor(sensor); await unit.saveCredential(bootstrap.credential);
    await unit.audit(sensor.sensorId, "network.bootstrap.issued", operator.user.id, bootstrap.credential.id, now.toISOString(), "user");
    return { sensorId: sensor.sensorId, token: bootstrap.token, expiresAt: bootstrap.credential.expiresAt, tokenShownOnce: true };
  });
}

export async function disableNetworkSensor(request: Request, sensorId: string, repository: NetworkSensorRepository = postgresNetworkSensorRepository) {
  if (!networkSensorConfiguration().enabled) networkFailure("PROVIDER_UNAVAILABLE", 503, "Network provisioning is disabled.");
  const operator = await authorizeApi("network.sensor.manage", request);
  if (!operator.ok || operator.principalType !== "user") networkFailure("PERMISSION_DENIED", 403, "Authorized operator is required.");
  return repository.transaction(operator.scope, async (unit) => {
    const sensor = await unit.getSensor(sensorId);
    if (!sensor) networkFailure("PERMANENT_REJECTION", 404, "Sensor not found.");
    await unit.saveSensor({ ...sensor, state: "DISABLED" });
    await unit.audit(sensorId, "network.sensor.revoked", operator.user.id, "all_sensor_credentials", new Date().toISOString(), "user");
  });
}
