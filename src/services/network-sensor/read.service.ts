import "server-only";
import { authorizeApi } from "@/lib/api/auth";
import { networkSensorConfiguration } from "@/lib/network-sensor/config";
import { networkFailure } from "@/lib/network-sensor/errors";
import { independentNetworkRow } from "@/lib/network-sensor/read-model";
import { postgresNetworkSensorRepository } from "@/repositories/network-sensor/postgres.repository";
import type { NetworkReadQuery } from "@/types/network-sensor";

// No existing /network route/provider is redirected here in N1.
export async function readIndependentNetwork(request: Request, query: NetworkReadQuery) {
  const operator = await authorizeApi("network.view", request);
  if (!operator.ok) networkFailure("PERMISSION_DENIED", 403, "Network read authorization is required.");
  if (!networkSensorConfiguration().enabled) return { provider: "UNREGISTERED", rows: [] };
  const permission = query.recordType === "flow" ? "network.connection.view" : query.recordType === "sensor_health" ? "network.sensor.view" : "network.evidence.view";
  const details = await authorizeApi(permission, request);
  if (!details.ok || details.scope.tenantId !== operator.scope.tenantId || details.scope.organizationId !== operator.scope.organizationId || details.scope.environmentId !== operator.scope.environmentId) networkFailure("PERMISSION_DENIED", 403, "Scoped Network detail permission is required.");
  const rows = await postgresNetworkSensorRepository.list(operator.scope, query);
  return { provider: "NETWORK_SENSOR", rows: rows.map((row) => independentNetworkRow(row)) };
}
