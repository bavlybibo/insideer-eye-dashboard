import type { Sql } from "postgres";
import { randomUUID } from "node:crypto";
import type { NetworkCredential, NetworkScope, NetworkSensorRegistration } from "@/types/network-sensor";

export function networkSensorStore(tx: Sql, scope: NetworkScope) {
  async function getSensor(sensorId: string) {
    const rows = await tx<{ record: NetworkSensorRegistration }[]>`select record || jsonb_build_object('tenantId',tenant_id,'organizationId',organization_id,'environmentId',environment_id,'sensorId',sensor_id,'provider',provider,'principalId',principal_id,'sensorVersion',sensor_version,'state',state) as record from insideer_network.sensor where sensor_id=${sensorId} for update`;
    return rows[0]?.record ?? null;
  }
  return {
    getSensor,
    async getCredential(sensorId: string, keyId: string): Promise<NetworkCredential | null> {
      const rows = await tx<{ credential: NetworkCredential; registration: NetworkSensorRegistration }[]>`
        select s.record || jsonb_build_object('tenantId',s.tenant_id,'organizationId',s.organization_id,'environmentId',s.environment_id,'sensorId',s.sensor_id,'provider',s.provider,'principalId',s.principal_id,'sensorVersion',s.sensor_version,'state',s.state) as registration, jsonb_build_object(
          'id',c.id,'keyId',c.key_id,'kind',c.kind,'secretHash',c.secret_hash,
          'issuedAt',c.issued_at,'expiresAt',c.expires_at,'revokedAt',c.revoked_at,'consumedAt',c.consumed_at,
          'rotationNumber',c.rotation_number,'replacesCredentialId',c.replaces_credential_id,'overlapEndsAt',c.overlap_ends_at
        ) as credential from insideer_network.sensor_credential c
        join insideer_network.sensor s using (tenant_id,organization_id,environment_id,sensor_id,principal_id)
        where c.sensor_id=${sensorId} and c.key_id=${keyId} for update of c,s`;
      if (!rows[0]) return null;
      return { ...rows[0].registration, ...rows[0].credential };
    },
    async saveSensor(sensor: NetworkSensorRegistration) {
      await tx`insert into insideer_network.sensor (tenant_id,organization_id,environment_id,sensor_id,provider,principal_id,sensor_version,state,record)
        values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${sensor.sensorId},${sensor.provider},${sensor.principalId},${sensor.sensorVersion},${sensor.state},${tx.json(sensor)})
        on conflict (tenant_id,organization_id,environment_id,sensor_id) do update set
          state=excluded.state,sensor_version=excluded.sensor_version,record=excluded.record,updated_at=now()
        where insideer_network.sensor.principal_id=excluded.principal_id and insideer_network.sensor.provider=excluded.provider`;
    },
    async saveCredential(credential: NetworkCredential) {
      await tx`insert into insideer_network.sensor_credential
        (tenant_id,organization_id,environment_id,sensor_id,principal_id,id,key_id,kind,secret_hash,issued_at,expires_at,revoked_at,consumed_at,rotation_number,replaces_credential_id,overlap_ends_at)
        values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${credential.sensorId},${credential.principalId},${credential.id},${credential.keyId},${credential.kind},${credential.secretHash},${credential.issuedAt},${credential.expiresAt},${credential.revokedAt ?? null},${credential.consumedAt ?? null},${credential.rotationNumber},${credential.replacesCredentialId ?? null},${credential.overlapEndsAt ?? null})
        on conflict (tenant_id,organization_id,environment_id,sensor_id,id) do update set
          kind=excluded.kind,revoked_at=excluded.revoked_at,consumed_at=excluded.consumed_at,
          replaces_credential_id=excluded.replaces_credential_id,overlap_ends_at=excluded.overlap_ends_at
        where insideer_network.sensor_credential.key_id=excluded.key_id
          and insideer_network.sensor_credential.secret_hash=excluded.secret_hash`;
    },
    async consumeRequestBudget(sensorId: string, maximum: number, now: string) {
      const rows = await tx`update insideer_network.sensor set
        request_count=case when request_window_at is null or request_window_at<=${now}::timestamptz-interval '1 minute' then 1 else request_count+1 end,
        request_window_at=case when request_window_at is null or request_window_at<=${now}::timestamptz-interval '1 minute' then ${now}::timestamptz else request_window_at end
        where sensor_id=${sensorId} and (request_window_at is null or request_window_at<=${now}::timestamptz-interval '1 minute' or request_count<${maximum}) returning sensor_id`;
      return rows.length === 1;
    },
    async revokeCredential(sensorId: string, credentialId: string, now: string) {
      await tx`update insideer_network.sensor_credential set revoked_at=${now}::timestamptz where sensor_id=${sensorId} and id=${credentialId}`;
    },
    async hasPendingRotation(sensorId: string, predecessorId: string, now: string) {
      const rows = await tx<{ active: boolean }[]>`select exists(select 1 from insideer_network.sensor_credential where sensor_id=${sensorId} and replaces_credential_id=${predecessorId} and kind='ROTATION_PENDING' and revoked_at is null and expires_at>${now}::timestamptz and overlap_ends_at>${now}::timestamptz) as active`;
      return Boolean(rows[0]?.active);
    },
    async audit(sensorId: string, event: string, principalId: string, credentialId: string, now: string, actorType: "user" | "provider" = "provider") {
      const id = `audit_network_${randomUUID()}`;
      const record = { ...scope, id, type: event, actorId: principalId, actorType, targetId: sensorId,
        correlationId: id, occurredAt: now, outcome: "success", details: { credentialId, sourceClass: "NETWORK_SENSOR" } };
      await tx`insert into security_audit_events (id,tenant_id,organization_id,environment_id,event_type,actor_id,occurred_at,outcome,record)
        values (${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${event},${principalId},${now},'success',${tx.json(record)})`;
    },
  };
}
