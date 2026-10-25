import type { Sql } from "postgres";
import { z } from "zod";
import type { NetworkReadObservation, NetworkReadQuery, NetworkStoredObservation } from "@/types/network-sensor";

const text = z.string().min(1).max(512).refine((value) => !value.includes("\0"));
const querySchema = z.strictObject({
  recordType: z.enum(["flow", "dns", "tls", "asset", "detection", "sensor_health", "correlation"]).optional(),
  sensorId: text.optional(),
  cursor: z.strictObject({ observedAt: z.string().datetime({ offset: true }), observationId: text, sensorId: text }).optional(),
  limit: z.number().int().min(1).max(100),
});

export async function listNetworkObservations(tx: Sql, input: NetworkReadQuery): Promise<NetworkReadObservation[]> {
  const query = querySchema.parse(input), cursor = query.cursor;
  const rows = await tx<{ record: NetworkStoredObservation; evidence_availability: NetworkReadObservation["evidenceAvailability"] }[]>`
    select o.record, case
      when o.record_type not in ('detection','correlation') then 'NOT_APPLICABLE'
      when jsonb_array_length(o.evidence_capsules)=0 then 'UNKNOWN'
      when exists (select 1 from jsonb_array_elements(o.evidence_capsules) c
        where not exists (select 1 from insideer_network.observation s
          where s.tenant_id=o.tenant_id and s.organization_id=o.organization_id and s.environment_id=o.environment_id
          and s.sensor_id=o.sensor_id and s.observation_id=c->>'observationId'
          and s.canonical_sha256=c->>'canonicalSha256' and (s.expires_at>now() or s.legal_hold))) then 'CAPSULE_ONLY'
      else 'ORIGINALS_AVAILABLE' end as evidence_availability
    from insideer_network.observation o
    where (${query.recordType ?? null}::text is null or o.record_type=${query.recordType ?? null})
      and (${query.sensorId ?? null}::text is null or o.sensor_id=${query.sensorId ?? null})
      and (${cursor?.observedAt ?? null}::timestamptz is null
        or o.observed_at<${cursor?.observedAt ?? null}::timestamptz
        or (o.observed_at=${cursor?.observedAt ?? null}::timestamptz
          and (o.observation_id>${cursor?.observationId ?? null}
            or (o.observation_id=${cursor?.observationId ?? null} and o.sensor_id>${cursor?.sensorId ?? null}))))
      and (o.expires_at>now() or o.legal_hold)
    order by o.observed_at desc,o.observation_id asc,o.sensor_id asc limit ${query.limit}`;
  return rows.map((row) => ({ ...row.record, evidenceAvailability: row.evidence_availability }));
}
