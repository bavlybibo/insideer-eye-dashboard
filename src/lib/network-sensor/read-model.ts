import type { NetworkReadObservation } from "@/types/network-sensor";

export function independentNetworkRow(item: NetworkReadObservation, now = new Date()) {
  const age = now.getTime() - Date.parse(item.record.observedAt);
  const receiptAge = now.getTime() - Date.parse(item.receivedAt);
  return {
    sourceClass: item.sourceClass,
    providerId: item.identity.provider,
    sensorId: item.identity.sensorId,
    sourceObservationIds: [item.sourceIdentity.observationId],
    originalObservationIds: [item.sourceIdentity.originalObservationId],
    observedAt: item.record.observedAt,
    receivedAt: item.receivedAt,
    freshness: !Number.isFinite(age) || !Number.isFinite(receiptAge) || age < -300_000 || receiptAge < -300_000 ? "UNKNOWN" : age > 90_000 || receiptAge > 90_000 ? "STALE" : "FRESH",
    truthState: item.record.truthState,
    quality: item.record.quality,
    observation: item.record,
    evidenceAvailability: item.evidenceAvailability ?? (item.record.recordType === "detection" || item.record.recordType === "correlation" ? "UNKNOWN" : "NOT_APPLICABLE"),
    originalEvidenceAvailable: item.evidenceAvailability === "ORIGINALS_AVAILABLE",
    sourceCompleteness: item.record.recordType === "detection" ? item.record.completeness : undefined,
    effectiveCompleteness: item.record.recordType === "detection"
      ? item.evidenceAvailability !== "ORIGINALS_AVAILABLE" && item.record.completeness === "complete" ? "partial" : item.record.completeness
      : undefined,
    endpointIdentityAuthority: "NONE" as const,
  };
}

export function networkProviderSeam<T extends { sourceClass: "AGENT_DERIVED" }>(agentDerived: readonly T[], network: readonly NetworkReadObservation[], now = new Date()) {
  return { agentDerived, networkSensor: network.filter((item) => item.sourceClass === "NETWORK_SENSOR").map((item) => independentNetworkRow(item, now)),
    correlated: network.filter((item) => item.sourceClass === "CORRELATED").map((item) => independentNetworkRow(item, now)) };
}
