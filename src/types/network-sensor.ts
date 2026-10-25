import type { EntityScope } from "@/types/tenancy";
import type { CanonicalNetworkRecordV1, NetworkObservationEnvelopeV1 } from "../../modules/network-sensor/backend-integration/src/contracts";

export type { CanonicalNetworkRecordV1, NetworkObservationEnvelopeV1 };
export type NetworkSourceClass = "AGENT_DERIVED" | "NETWORK_SENSOR" | "CORRELATED";
// The approved JSON Schema makes flow duration optional; the retained proposal
// type predates that correction. Reconcile here without rewriting imported V1.
export type NetworkRecord = Exclude<CanonicalNetworkRecordV1, { recordType: "flow" }>
  | (Omit<Extract<CanonicalNetworkRecordV1, { recordType: "flow" }>, "durationMilliseconds"> & { durationMilliseconds?: number });
export type NetworkEnvelope = Omit<NetworkObservationEnvelopeV1, "observations"> & { observations: NetworkRecord[] };
export type NetworkRecordClass = "normalized_observation" | "dns_metadata" | "tls_metadata" | "flow_summary" | "passive_asset" | "detection" | "sensor_health" | "correlation";
export type NetworkScope = EntityScope;
export type NetworkMachinePermission = "network.observations.ingest" | "network.sensor.heartbeat";
export type NetworkIdentity = EntityScope & {
  sensorId: string;
  provider: "independent_network_sensor";
  sensorVersion: string;
  principalId: string;
  credentialId: string;
};
export type NetworkRetentionPolicy = {
  enabled: true;
  retainForSeconds: number;
  maximumRows: number;
  maximumBytes: number;
  expiryJobVersion: "1";
  legalHold: "disabled" | "authorized_quota_accounted";
};
export type NetworkRetentionPolicies = Partial<Record<NetworkRecordClass, NetworkRetentionPolicy>>;
export type NetworkSourceIdentity = {
  identityVersion: "network-observation-v2";
  sourceEpochId: string;
  streamKind: string;
  sourceRecordIdentity: string;
  sourceRecordSha256: string;
  originalObservationId: string;
  observationId: string;
};
export type NetworkStoredObservation = {
  identity: NetworkIdentity;
  sourceIdentity: NetworkSourceIdentity;
  record: NetworkRecord;
  canonicalSha256: string;
  receivedAt: string;
  expiresAt: string;
  recordClasses: NetworkRecordClass[];
  sourceClass: "NETWORK_SENSOR" | "CORRELATED";
  evaluatedAt?: string;
  retainedBytes: number;
};
// Availability is a read-time projection, never a mutation of immutable source.
export type NetworkReadObservation = NetworkStoredObservation & {
  evidenceAvailability?: "NOT_APPLICABLE" | "ORIGINALS_AVAILABLE" | "CAPSULE_ONLY" | "UNKNOWN";
};
export type NetworkReadQuery = {
  recordType?: NetworkRecord["recordType"];
  sensorId?: string;
  cursor?: { observedAt: string; observationId: string; sensorId: string };
  limit: number;
};
export type NetworkDisposition = { observationId: string; disposition: "accepted" | "duplicate" | "permanent_rejection"; code?: string };
export type NetworkBatchReceipt = { batchId: string; dispositions: NetworkDisposition[]; receivedAt: string };
export type NetworkSensorRegistration = EntityScope & {
  sensorId: string;
  provider: "independent_network_sensor";
  sensorVersion: string;
  principalId: string;
  state: "ACTIVE" | "DISABLED";
  retention: NetworkRetentionPolicies;
  maximumRequestsPerMinute: number;
};
export type NetworkCredential = NetworkSensorRegistration & {
  id: string;
  keyId: string;
  kind: "BOOTSTRAP" | "ACTIVE" | "ROTATION_PENDING";
  secretHash: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt?: string;
  consumedAt?: string;
  rotationNumber: number;
  replacesCredentialId?: string;
  overlapEndsAt?: string;
};
