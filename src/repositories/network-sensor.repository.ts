import type { NetworkBatchReceipt, NetworkCredential, NetworkIdentity, NetworkRecordClass, NetworkScope, NetworkSensorRegistration, NetworkStoredObservation, NetworkReadObservation, NetworkReadQuery } from "@/types/network-sensor";

export type NetworkEvidenceCapsule = { observationId: string; originalObservationId: string; canonicalSha256: string; observedAt: string; sourceClass: "NETWORK_SENSOR" | "CORRELATED" };
export type NetworkPersistedItem = { observation: NetworkStoredObservation; evidenceCapsules: NetworkEvidenceCapsule[] };
export type NetworkUsage = { recordClass: NetworkRecordClass; rows: number; bytes: number };
export interface NetworkSensorUnitOfWork {
  getSensor(sensorId: string): Promise<NetworkSensorRegistration | null>;
  getCredential(sensorId: string, keyId: string): Promise<NetworkCredential | null>;
  saveSensor(sensor: NetworkSensorRegistration): Promise<void>;
  saveCredential(credential: NetworkCredential): Promise<void>;
  revokeCredential(sensorId: string, credentialId: string, now: string): Promise<void>;
  hasPendingRotation(sensorId: string, predecessorId: string, now: string): Promise<boolean>;
  consumeRequestBudget(sensorId: string, maximum: number, now: string): Promise<boolean>;
  audit(sensorId: string, event: string, principalId: string, credentialId: string, now: string, actorType?: "user" | "provider"): Promise<void>;
}
export interface NetworkObservationUnitOfWork {
  getBatch(sensorId: string, batchId: string): Promise<{ digest: string; receipt: NetworkBatchReceipt } | null>;
  getObservations(sensorId: string, ids: readonly string[]): Promise<NetworkStoredObservation[]>;
  getOriginalObservations(sensorId: string, epoch: string, ids: readonly string[]): Promise<NetworkStoredObservation[]>;
  getUsage(): Promise<NetworkUsage[]>;
  insertObservations(items: readonly NetworkPersistedItem[]): Promise<void>;
  saveBatch(identity: NetworkIdentity, digest: string, receipt: NetworkBatchReceipt, expiresAt: string, classes: NetworkRecordClass[], retainedBytes: number): Promise<void>;
}
export type NetworkUnitOfWork = NetworkSensorUnitOfWork & NetworkObservationUnitOfWork;
export interface NetworkSensorRepository {
  transaction<T>(scope: NetworkScope, work: (unit: NetworkUnitOfWork) => Promise<T>): Promise<T>;
  list(scope: NetworkScope, query: NetworkReadQuery): Promise<NetworkReadObservation[]>;
  expire(scope: NetworkScope, now: string, limit: number): Promise<number>;
}
// Conceptual domain boundaries share one scoped transaction/pool, rather than
// creating four competing DB pools or storing anything in an Agent repository.
export type NetworkObservationRepository = NetworkSensorRepository;
export type NetworkAssetRepository = Pick<NetworkSensorRepository, "list">;
export type NetworkDetectionRepository = Pick<NetworkSensorRepository, "list">;
