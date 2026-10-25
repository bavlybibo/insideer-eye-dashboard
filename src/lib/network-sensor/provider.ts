import type { NetworkIdentity, NetworkRecord } from "@/types/network-sensor";
import { networkFailure } from "@/lib/network-sensor/errors";

export function assertNetworkRecordIdentity(identity: NetworkIdentity, record: NetworkRecord) {
  if (record.scope.tenantId !== identity.tenantId || record.scope.organizationId !== identity.organizationId || record.scope.environmentId !== identity.environmentId || record.sensorId !== identity.sensorId) networkFailure("SCOPE_MISMATCH", 403, "Record does not match authenticated sensor scope.");
  if (record.sourceType === "ipfix" || record.quality.collectionMode === "flow_export") networkFailure("PERMANENT_REJECTION", 422, "IPFIX is not an N1 source.");
  if (record.provenance === "endpoint_observed" || record.provenance === "provider_verified") networkFailure("PERMANENT_REJECTION", 422, "Independent Network cannot claim endpoint/provider verification.");
  if ((["synthetic", "pcap_replay"].includes(record.sourceType) || ["simulated", "replay"].includes(record.quality.collectionMode)) && record.truthState !== "simulated") networkFailure("PERMANENT_REJECTION", 422, "Synthetic/replay input cannot become live truth.");
  if ((record.recordType === "flow" || record.recordType === "asset") && Date.parse(record.lastSeen) < Date.parse(record.firstSeen)) networkFailure("PERMANENT_REJECTION", 422, "Observation interval is inverted.");
  if (record.recordType === "sensor_health" && record.sensorVersion !== identity.sensorVersion) networkFailure("SCOPE_MISMATCH", 403, "Health version does not match registered sensor.");
  if (record.recordType === "detection" && (!["NET-RARE-DEST-001", "NET-SCAN-001", "NET-DNS-BURST-001", "NET-BEACON-001"].includes(record.ruleId) || record.ruleVersion !== "1.0.0")) networkFailure("PERMANENT_REJECTION", 422, "Only the four approved versioned Network rules are accepted.");
  if (record.recordType === "asset" && (record.identityState === "verified" || record.relatedEndpointState === "provider_verified")) networkFailure("PERMANENT_REJECTION", 422, "Passive asset identity cannot become verified endpoint identity.");
  if (record.recordType === "asset" && (record.relatedEndpointId !== undefined || record.relatedEndpointState !== "unknown")) networkFailure("PERMANENT_REJECTION", 422, "Endpoint links require a separate evidenced correlation record.");
  if (record.recordType === "correlation" && (record.state !== "correlated" || record.provenance !== "correlated" || record.evidenceIds.length === 0 || Date.parse(record.windowEnd) < Date.parse(record.windowStart) || Date.parse(record.windowEnd) - Date.parse(record.windowStart) > 86_400_000)) networkFailure("PERMANENT_REJECTION", 422, "Correlation requires bounded correlated evidence.");
}

export function networkSensorHealth(record: Extract<NetworkRecord, { recordType: "sensor_health" }>, receivedAt: string, now = new Date()) {
  const receiptAge = now.getTime() - Date.parse(receivedAt);
  const sourceAge = now.getTime() - Date.parse(record.lastSourceRecordAt);
  const qualityAge = now.getTime() - Date.parse(record.quality.observedAt);
  const connected = Number.isFinite(receiptAge) && receiptAge >= -300_000 && receiptAge <= 90_000;
  const unknown = !Number.isFinite(sourceAge) || !Number.isFinite(qualityAge) || sourceAge < -300_000 || qualityAge < -300_000;
  const stale = !unknown && (sourceAge > 90_000 || qualityAge > 90_000);
  const sourceStates = Object.values(record.sourceStates);
  const unavailable = !sourceStates.length || sourceStates.some((state) => ["error", "disabled", "offline", "starting"].includes(state));
  const loss = record.droppedRecords > 0 || record.parseFailures > 0 || record.quality.lossCounter > 0;
  const pressure = record.queueUtilizationPercent >= 80;
  const simulated = record.truthState === "simulated" || ["simulated", "replay"].includes(record.quality.collectionMode);
  const degraded = record.quality.providerState !== "active" || record.quality.coverage !== "full" || sourceStates.some((state) => state === "degraded") || loss || pressure;
  return { sourceClass: "NETWORK_SENSOR" as const, connected, healthy: connected && !simulated && !unknown && !stale && !unavailable && !degraded,
    sourceState: simulated ? "simulated" : unknown ? "unknown" : stale ? "stale" : unavailable ? "unavailable" : degraded ? "degraded" : "available",
    queuePressure: pressure, lossRecorded: loss, observedAt: record.observedAt, receivedAt };
}
