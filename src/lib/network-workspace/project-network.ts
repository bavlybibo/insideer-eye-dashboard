import { networkRecordSchema } from "@/schemas/network-sensor.schema";
import { assertNetworkRecordIdentity, networkSensorHealth } from "@/lib/network-sensor/provider";
import { independentNetworkRow } from "@/lib/network-sensor/read-model";
import { networkDigest, networkSourceIdentity } from "@/lib/network-sensor/identity";
import { adaptNetworkDetection } from "@/lib/network-sensor/evidence-adapter";
import { networkRecordPresentation } from "@/lib/network-workspace/network-facts";
import type { NetworkReadObservation } from "@/types/network-sensor";
import type { NetworkWorkspaceAccess, NetworkWorkspaceRecord } from "@/types/network-workspace-read";
import type { EntityScope } from "@/types/tenancy";

export function exactNetworkScope(left: EntityScope, right: EntityScope) {
  return ["tenantId", "organizationId", "environmentId"].every((key) => typeof left?.[key as keyof EntityScope] === "string" && left[key as keyof EntityScope] === right[key as keyof EntityScope]);
}
// Server-only projection boundary. Never return the stored DTO, credential or
// SERVICE identity to a client, even when an input carries extra private fields.
export function projectIndependentNetwork(item: NetworkReadObservation, scope: EntityScope, access: NetworkWorkspaceAccess, now: Date): NetworkWorkspaceRecord | null {
  const record = networkRecordSchema.parse(item.record);
  if (!exactNetworkScope(item.identity, scope) || !exactNetworkScope(record.scope, scope) || item.identity.provider !== "independent_network_sensor") throw new Error("Network read scope/provider mismatch");
  if (item.sourceClass !== (record.recordType === "correlation" ? "CORRELATED" : "NETWORK_SENSOR")) throw new Error("Explicit Network source class mismatch");
  if (!/^network-observation-v2_[a-f0-9]{64}$/u.test(item.sourceIdentity.observationId) || item.sourceIdentity.originalObservationId !== record.observationId
    || !Number.isFinite(Date.parse(item.receivedAt)) || item.canonicalSha256 !== networkDigest({ record, evaluatedAt: item.evaluatedAt })) throw new Error("Invalid immutable Network read binding");
  if (item.sourceIdentity.identityVersion !== "network-observation-v2" || item.sourceIdentity.sourceRecordSha256 !== networkDigest(record)
    || networkSourceIdentity(item.identity, record, item.sourceIdentity).observationId !== item.sourceIdentity.observationId) throw new Error("Network generation identity differs");
  assertNetworkRecordIdentity(item.identity, record);
  if (!(record.recordType === "flow" ? access.connections : record.recordType === "sensor_health" ? access.sensors : access.evidence)) return null;
  const projection = independentNetworkRow(item, now), presentation = networkRecordPresentation(record);
  let completeness = projection.effectiveCompleteness ?? (record.truthState === "simulated" ? "simulated" : record.quality.coverage);
  let evidenceState: NetworkWorkspaceRecord["evidenceState"] = "NOT_APPLICABLE";
  const facts = presentation.facts;
  if (record.recordType === "detection") {
    evidenceState = "UNAVAILABLE";
    try {
      const adapted = adaptNetworkDetection(item.identity, record, { evaluatedAt: item.evaluatedAt ?? "", immutableSourceSha256: item.canonicalSha256,
        originalObservationIds: item.evidenceAvailability === "ORIGINALS_AVAILABLE" ? record.evidenceIds : [] });
      completeness = adapted.evidence.completeness;
      evidenceState = completeness === "complete" ? "AVAILABLE" : "PARTIAL";
      facts.push({ label: "Evidence reference", value: adapted.evidence.evidenceId }, { label: "Evidence limitations", value: adapted.evidence.missingEvidence.join(", ") || "None derived" });
    } catch {
      completeness = completeness === "complete" ? "partial" : completeness;
      facts.push({ label: "Evidence adapter", value: "Unavailable: original evidence or representable source truth is missing" });
    }
  } else if (record.recordType === "correlation") evidenceState = item.evidenceAvailability === "ORIGINALS_AVAILABLE" ? "PARTIAL" : "UNAVAILABLE";
  const health = record.recordType === "sensor_health" ? networkSensorHealth(record, item.receivedAt, now) : undefined;
  return {
    key: JSON.stringify([item.sourceClass, item.identity.sensorId, item.sourceIdentity.observationId]), sourceClass: item.sourceClass,
    kind: record.recordType, observationId: item.sourceIdentity.observationId, originalObservationId: record.observationId,
    providerId: record.quality.providerId, sensorId: record.sensorId, observedAt: record.observedAt, receivedAt: item.receivedAt,
    freshness: projection.freshness as NetworkWorkspaceRecord["freshness"], truthState: record.truthState, completeness,
    title: presentation.title, summary: presentation.summary, facts,
    evidenceIds: record.recordType === "detection" || record.recordType === "correlation" ? record.evidenceIds.slice() : [], evidenceState,
    relatedObservationIds: record.recordType === "correlation" ? [record.networkObservationId] : record.recordType === "detection" ? record.evidenceIds.slice() : [],
    relatedObservationKeys: [],
    health: health ? { connected: health.connected, healthy: health.healthy, sourceState: health.sourceState, providerState: record.quality.providerState, queuePressure: health.queuePressure, lossRecorded: health.lossRecorded,
      sourceFresh: record.recordType === "sensor_health" && now.getTime() - Date.parse(record.lastSourceRecordAt) <= 90_000 && now.getTime() - Date.parse(record.lastSourceRecordAt) >= -300_000 } : undefined,
  };
}
