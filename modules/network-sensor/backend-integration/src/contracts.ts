/**
 * PROPOSED canonical network contracts v1 — TypeScript binding of
 * contracts/proposed/network-common-v1.schema.json plus the additive
 * NetworkObservationEnvelopeV1. Mirrors the Rust structs in
 * sensor-source/crates/insideer-network-sensor/src/contracts/.
 *
 * PROPOSED, not current production authority. No packet payloads, secrets,
 * or arbitrary vendor blobs may be carried by these types.
 */

export const NETWORK_SCHEMA_VERSION = "1.0";

/** Exact tenant/org/environment scope; mirrors EntityScope (tenancy.ts). */
export type EntityScopeV1 = {
  tenantId: string;
  organizationId: string;
  environmentId: string;
  siteId?: string;
  workspaceId?: string;
};

export type ProviderStateV1 =
  | "starting"
  | "active"
  | "degraded"
  | "error"
  | "disabled"
  | "offline";

export type CollectionModeV1 =
  | "native_event"
  | "flow_export"
  | "replay"
  | "polling_metadata"
  | "simulated"
  | "unavailable";

export type CoverageV1 = "full" | "partial" | "unavailable" | "unknown";

export type QualityV1 = {
  providerId: string;
  providerState: ProviderStateV1;
  collectionMode: CollectionModeV1;
  coverage: CoverageV1;
  coverageScope: string;
  lossCounter: number;
  restartCounter: number;
  observedAt: string;
};

export type EndpointV1 = {
  ip: string;
  port: number;
  mac?: string;
  hostname?: string;
  zone?: string;
};

export type SourceTypeV1 = "zeek" | "ipfix" | "pcap_replay" | "synthetic";
export type TruthStateV1 = "provider_observed" | "simulated" | "delayed" | "partial";
export type ProvenanceV1 =
  | "network_observed"
  | "endpoint_observed"
  | "correlated"
  | "provider_verified"
  | "inferred"
  | "unknown";

export type BaseFieldsV1 = {
  schemaVersion: "1.0";
  observationId: string;
  sensorId: string;
  scope: EntityScopeV1;
  sourceType: SourceTypeV1;
  sourceRecordId: string;
  observedAt: string;
  ingestedAt: string;
  truthState: TruthStateV1;
  provenance: ProvenanceV1;
  quality: QualityV1;
};

export type NetworkFlowV1 = BaseFieldsV1 & {
  recordType: "flow";
  flowId: string;
  source: EndpointV1;
  destination: EndpointV1;
  protocol: "tcp" | "udp" | "icmp" | "other";
  applicationProtocol?: string;
  direction: "inbound" | "outbound" | "lateral" | "unknown";
  firstSeen: string;
  lastSeen: string;
  durationMilliseconds: number;
  bytesSourceToDestination: number;
  bytesDestinationToSource: number;
  packetsSourceToDestination: number;
  packetsDestinationToSource: number;
  connectionState?: string;
};

export type DNSObservationV1 = BaseFieldsV1 & {
  recordType: "dns";
  queryId: string;
  client: EndpointV1;
  resolver: EndpointV1;
  queryName: string;
  queryType: string;
  responseCode: string;
  answers: string[];
  authoritative: boolean;
  latencyMilliseconds?: number;
};

export type TLSObservationV1 = BaseFieldsV1 & {
  recordType: "tls";
  tlsId: string;
  client: EndpointV1;
  server: EndpointV1;
  version: string;
  serverName?: string;
  cipher?: string;
  certificateSha256?: string;
  certificateSubject?: string;
  certificateIssuer?: string;
  certificateNotBefore?: string;
  certificateNotAfter?: string;
  established: boolean;
};

export type NetworkAssetV1 = BaseFieldsV1 & {
  recordType: "asset";
  assetId: string;
  identityState: "verified" | "stable_observed" | "provisional" | "ambiguous";
  classification: "workstation" | "server" | "gateway" | "printer" | "unknown";
  classificationConfidence: number;
  firstSeen: string;
  lastSeen: string;
  ipAddresses: string[];
  macAddresses: string[];
  hostnames: string[];
  observedServices: string[];
  protocols: string[];
  relatedEndpointId?: string;
  relatedEndpointState: "provider_verified" | "correlated" | "inferred" | "unknown";
};

export type NetworkDetectionV1 = BaseFieldsV1 & {
  recordType: "detection";
  detectionId: string;
  ruleId: string;
  ruleVersion: string;
  title: string;
  severity: "low" | "medium" | "high" | "critical";
  score: number;
  evidenceIds: string[];
  matchedFacts: string[];
  mitreTechniques?: string[];
  completeness: "complete" | "partial" | "provider_limited" | "simulated";
  missingEvidence: string[];
};

export type NetworkSensorHealthV1 = BaseFieldsV1 & {
  recordType: "sensor_health";
  capabilities: string[];
  sourceStates: Record<string, ProviderStateV1>;
  queueDepth: number;
  queueUtilizationPercent: number;
  parseFailures: number;
  droppedRecords: number;
  lastSourceRecordAt: string;
  lastSuccessfulIngestAt: string;
  clockSkewSeconds: number;
  sensorVersion: string;
  zeekVersion?: string;
};

export type NetworkEndpointCorrelationV1 = BaseFieldsV1 & {
  recordType: "correlation";
  correlationId: string;
  networkObservationId: string;
  endpointId?: string;
  deviceId?: string;
  userId?: string;
  processInstanceKey?: string;
  state: "correlated" | "provider_verified" | "inferred" | "unknown";
  method: "exact_five_tuple_and_time" | "ip_and_time" | "asset_link" | "manual" | "none";
  confidence: number;
  evidenceIds: string[];
  windowStart: string;
  windowEnd: string;
};

/** Discriminated union over recordType; unknown tags are rejected. */
export type CanonicalNetworkRecordV1 =
  | NetworkFlowV1
  | DNSObservationV1
  | TLSObservationV1
  | NetworkAssetV1
  | NetworkDetectionV1
  | NetworkSensorHealthV1
  | NetworkEndpointCorrelationV1;

/** Producer batch envelope (additive proposal; see contracts-proposed/). */
export type NetworkObservationEnvelopeV1 = {
  schemaVersion: "1.0";
  batchId: string;
  sensorId: string;
  scope: EntityScopeV1;
  generatedAt: string;
  observations: CanonicalNetworkRecordV1[];
};

/** Per-item batch disposition (handoff §17). */
export type ObservationDispositionV1 =
  | { observationId: string; disposition: "accepted" }
  | { observationId: string; disposition: "duplicate" }
  | { observationId: string; disposition: "retryable_failure"; code: ApiErrorCodeV1; detail: string }
  | { observationId: string; disposition: "permanent_rejection"; code: ApiErrorCodeV1; detail: string };

/** Closed producer/consumer error-code set (handoff §17 / api-reference). */
export const API_ERROR_CODES = [
  "MALFORMED",
  "UNSUPPORTED_SCHEMA",
  "AUTHENTICATION_FAILED",
  "SCOPE_MISMATCH",
  "PERMISSION_DENIED",
  "DUPLICATE",
  "RATE_LIMITED",
  "PROVIDER_UNAVAILABLE",
  "RETRYABLE_STORAGE_FAILURE",
  "PERMANENT_REJECTION",
] as const;

export type ApiErrorCodeV1 = (typeof API_ERROR_CODES)[number];

export function isApiErrorCode(value: string): value is ApiErrorCodeV1 {
  return (API_ERROR_CODES as readonly string[]).includes(value);
}
