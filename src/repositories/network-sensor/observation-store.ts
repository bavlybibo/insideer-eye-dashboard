import type { Sql } from "postgres";
import { persistNetworkDerived } from "@/repositories/network-sensor/derived-store";
import type { NetworkPersistedItem } from "@/repositories/network-sensor.repository";
import type { NetworkBatchReceipt, NetworkIdentity, NetworkScope, NetworkStoredObservation, NetworkRecordClass } from "@/types/network-sensor";

export function networkObservationStore(tx: Sql, scope: NetworkScope) {
  return {
    async getBatch(sensorId: string, batchId: string) {
      const rows = await tx<{ digest: string; receipt: NetworkBatchReceipt }[]>`select immutable_sha256 as digest,receipt from insideer_network.ingestion_batch where sensor_id=${sensorId} and batch_id=${batchId}`;
      return rows[0] ?? null;
    },
    async getObservations(sensorId: string, ids: readonly string[]) {
      if (!ids.length) return [];
      const rows = await tx<{ record: NetworkStoredObservation }[]>`select record from insideer_network.observation where sensor_id=${sensorId} and observation_id=any(${[...ids]}) limit 1001`;
      return rows.map((row) => row.record);
    },
    async getOriginalObservations(sensorId: string, epoch: string, ids: readonly string[]) {
      if (!ids.length) return [];
      const rows = await tx<{ record: NetworkStoredObservation }[]>`select record from insideer_network.observation where sensor_id=${sensorId} and source_epoch_id=${epoch} and original_observation_id=any(${[...ids]}) and expires_at>now() limit 2001`;
      return rows.map((row) => row.record);
    },
    async getUsage() {
      const rows = await tx<{ record_class: NetworkRecordClass; rows: string; bytes: string }[]>`
        with retained as (
          select record_classes,retained_bytes from insideer_network.observation
          union all select record_classes,retained_bytes from insideer_network.ingestion_batch
        ) select c.value as record_class,count(*)::text as rows,coalesce(sum(o.retained_bytes),0)::text as bytes
        from retained o cross join lateral jsonb_array_elements_text(o.record_classes) c(value) group by c.value`;
      return rows.map((row) => ({ recordClass: row.record_class, rows: Number(row.rows), bytes: Number(row.bytes) }));
    },
    async insertObservations(items: readonly NetworkPersistedItem[]) {
      if (!items.length) return;
      const rows = items.map(({ observation: item, evidenceCapsules }) => ({
        tenant_id: scope.tenantId, organization_id: scope.organizationId, environment_id: scope.environmentId,
        sensor_id: item.identity.sensorId, observation_id: item.sourceIdentity.observationId,
        identity_version: item.sourceIdentity.identityVersion, source_epoch_id: item.sourceIdentity.sourceEpochId,
        stream_kind: item.sourceIdentity.streamKind, source_record_identity: item.sourceIdentity.sourceRecordIdentity,
        source_record_sha256: item.sourceIdentity.sourceRecordSha256, original_observation_id: item.sourceIdentity.originalObservationId,
        record_type: item.record.recordType, source_class: item.sourceClass, observed_at: item.record.observedAt,
        received_at: item.receivedAt, expires_at: item.expiresAt, canonical_sha256: item.canonicalSha256, retained_bytes: item.retainedBytes,
        record_classes: tx.json(item.recordClasses), record: tx.json(item), evidence_capsules: tx.json(evidenceCapsules),
      }));
      await tx`insert into insideer_network.observation ${tx(rows)}`;
      await persistNetworkDerived(tx, scope, items);
    },
    async saveBatch(identity: NetworkIdentity, digest: string, receipt: NetworkBatchReceipt, expiresAt: string, classes: NetworkRecordClass[], retainedBytes: number) {
      await tx`insert into insideer_network.ingestion_batch (tenant_id,organization_id,environment_id,sensor_id,batch_id,immutable_sha256,credential_id,received_at,expires_at,receipt,record_classes,retained_bytes)
        values (${scope.tenantId},${scope.organizationId},${scope.environmentId},${identity.sensorId},${receipt.batchId},${digest},${identity.credentialId},${receipt.receivedAt},${expiresAt},${tx.json(receipt)},${tx.json(classes)},${retainedBytes})`;
    },
  };
}
