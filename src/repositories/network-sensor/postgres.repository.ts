import "server-only";
import { getPostgresClient } from "@/repositories/postgres-insider-risk/client";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { networkSensorStore } from "@/repositories/network-sensor/sensor-store";
import { networkObservationStore } from "@/repositories/network-sensor/observation-store";
import { networkIdentityHash } from "@/lib/network-sensor/identity";
import type { NetworkSensorRepository } from "@/repositories/network-sensor.repository";
import { listNetworkObservations } from "@/repositories/network-sensor/read-store";

export const postgresNetworkSensorRepository: NetworkSensorRepository = {
  async transaction(scope, work) {
    return withRlsScope(getPostgresClient(), scope, async (tx) => {
      // Serialize the exact scope's quotas/batch/credential transitions across
      // sensors, not a process-local mutex or a different pool.
      await tx`select pg_advisory_xact_lock(hashtextextended(${networkIdentityHash([scope.tenantId, scope.organizationId, scope.environmentId])},0))`;
      return work({ ...networkSensorStore(tx, scope), ...networkObservationStore(tx, scope) });
    });
  },
  async list(scope, query) {
    return withRlsScope(getPostgresClient(), scope, (tx) => listNetworkObservations(tx, query));
  },
  async expire(scope, now, limit) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000 || !Number.isFinite(Date.parse(now))) throw new Error("Network expiry bound is invalid");
    return withRlsScope(getPostgresClient(), scope, async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${networkIdentityHash([scope.tenantId, scope.organizationId, scope.environmentId])},0))`;
      const deleted = await tx`delete from insideer_network.observation where (tenant_id,organization_id,environment_id,sensor_id,observation_id) in
        (select tenant_id,organization_id,environment_id,sensor_id,observation_id from insideer_network.observation where expires_at<=${now}::timestamptz and not legal_hold order by expires_at,observation_id limit ${limit}) returning observation_id`;
      await tx`delete from insideer_network.ingestion_batch where (tenant_id,organization_id,environment_id,sensor_id,batch_id) in
        (select tenant_id,organization_id,environment_id,sensor_id,batch_id from insideer_network.ingestion_batch where expires_at<=${now}::timestamptz order by expires_at,batch_id limit ${limit})`;
      await tx`delete from insideer_network.sensor_credential c where (c.tenant_id,c.organization_id,c.environment_id,c.sensor_id,c.id) in
        (select c.tenant_id,c.organization_id,c.environment_id,c.sensor_id,c.id from insideer_network.sensor_credential c
          where (c.expires_at<=${now}::timestamptz or c.revoked_at<=${now}::timestamptz
            or (c.kind='ROTATION_PENDING' and c.overlap_ends_at<=${now}::timestamptz))
          and not exists (select 1 from insideer_network.ingestion_batch b where b.tenant_id=c.tenant_id and b.organization_id=c.organization_id and b.environment_id=c.environment_id and b.sensor_id=c.sensor_id and b.credential_id=c.id)
          and not exists (select 1 from insideer_network.sensor_credential r where r.tenant_id=c.tenant_id and r.organization_id=c.organization_id and r.environment_id=c.environment_id and r.sensor_id=c.sensor_id and r.replaces_credential_id=c.id)
          order by c.expires_at,c.id limit ${limit})`;
      return deleted.length;
    });
  },
};
