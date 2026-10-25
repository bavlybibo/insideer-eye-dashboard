import type { Sql } from "postgres";
import { createHash } from "node:crypto";
import { networkFailure } from "@/lib/network-sensor/errors";
import type { NetworkPersistedItem } from "@/repositories/network-sensor.repository";
import type { NetworkScope } from "@/types/network-sensor";

export async function persistNetworkDerived(tx: Sql, scope: NetworkScope, items: readonly NetworkPersistedItem[]) {
  const identifiers: Record<string, string>[] = [], assets: Record<string, string>[] = [];
  const correlations: Record<string, string | number>[] = [];
  for (const { observation: item, evidenceCapsules } of items) {
    const record = item.record;
    const base = { tenant_id: scope.tenantId, organization_id: scope.organizationId, environment_id: scope.environmentId,
      sensor_id: item.identity.sensorId, observation_id: item.sourceIdentity.observationId };
    if (record.recordType === "asset") {
      assets.push({ ...base, asset_id: record.assetId });
      const claims = [...record.ipAddresses.map((value) => ["ip", value]), ...record.macAddresses.map((value) => ["mac", value]), ...record.hostnames.map((value) => ["hostname", value])];
      for (const [kind, value] of claims) identifiers.push({ ...base, asset_id: record.assetId,
        identifier_kind: kind, identifier_sha256: createHash("sha256").update(value).digest("hex"), first_seen: record.firstSeen, last_seen: record.lastSeen });
    }
    if (record.recordType === "correlation") {
      const source = evidenceCapsules.find((capsule) => capsule.originalObservationId === record.networkObservationId);
      if (!source) networkFailure("PERMANENT_REJECTION", 422, "Correlation requires its scoped original source.");
      correlations.push({ ...base, correlation_id: record.correlationId, network_observation_id: source.observationId,
        state: "correlated", confidence: record.confidence, window_start: record.windowStart, window_end: record.windowEnd });
    }
  }
  if (identifiers.length > 4096) networkFailure("PERMANENT_REJECTION", 413, "Passive asset claim budget exceeded.");
  const uniqueIdentifiers = new Map<string, Record<string, string>>();
  for (const row of identifiers) {
    const key = JSON.stringify([row.sensor_id, row.asset_id, row.identifier_kind, row.identifier_sha256]);
    const previous = uniqueIdentifiers.get(key);
    if (!previous) { uniqueIdentifiers.set(key, row); continue; }
    if (Date.parse(row.first_seen) < Date.parse(previous.first_seen)) previous.first_seen = row.first_seen;
    if (Date.parse(row.last_seen) > Date.parse(previous.last_seen) || (Date.parse(row.last_seen) === Date.parse(previous.last_seen) && row.observation_id > previous.observation_id)) {
      previous.last_seen = row.last_seen; previous.observation_id = row.observation_id;
    }
  }
  // Each canonical record persists once; auxiliary tables contain only bounded
  // identifiers/references, never another copy of full canonical JSON.
  if (uniqueIdentifiers.size) await tx`insert into insideer_network.asset_identifier ${tx([...uniqueIdentifiers.values()])}
    on conflict (tenant_id,organization_id,environment_id,sensor_id,asset_id,identifier_kind,identifier_sha256)
    do update set first_seen=least(insideer_network.asset_identifier.first_seen,excluded.first_seen),
      observation_id=case when excluded.last_seen>insideer_network.asset_identifier.last_seen or (excluded.last_seen=insideer_network.asset_identifier.last_seen and excluded.observation_id>insideer_network.asset_identifier.observation_id) then excluded.observation_id else insideer_network.asset_identifier.observation_id end,
      last_seen=greatest(insideer_network.asset_identifier.last_seen,excluded.last_seen)`;
  if (assets.length) await tx`insert into insideer_network.asset_observation ${tx(assets)}`;
  if (correlations.length) await tx`insert into insideer_network.endpoint_correlation ${tx(correlations)}`;
}
