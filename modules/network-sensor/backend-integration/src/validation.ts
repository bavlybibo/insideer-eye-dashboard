/**
 * Strict runtime validators for the PROPOSED canonical records. These are the
 * backend-side gate every ingested record must pass — unknown fields are
 * rejected (the closed-contract rule), bounds mirror the JSON Schemas, and
 * scope must be exact. Validation failures map onto the closed error codes.
 */

import {
  API_ERROR_CODES,
  type ApiErrorCodeV1,
  type CanonicalNetworkRecordV1,
  type EndpointV1,
  type EntityScopeV1,
  type NetworkObservationEnvelopeV1,
} from "./contracts.ts";

const MAX_STRING = (field: string, value: unknown, max: number, min = 1): string => {
  if (typeof value !== "string" || value.length < min || value.length > max) {
    throw new ValidationError("MALFORMED", `${field} must be a string of ${min}-${max} characters`);
  }
  return value;
};

const MAX_ITEMS = (field: string, value: unknown, max: number): unknown[] => {
  if (!Array.isArray(value) || value.length > max) {
    throw new ValidationError("MALFORMED", `${field} must be an array of at most ${max} items`);
  }
  return value;
};

const INT = (field: string, value: unknown, min: number, max: number): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new ValidationError("MALFORMED", `${field} must be an integer in [${min}, ${max}]`);
  }
  return value;
};

const RFC3339 = (field: string, value: unknown): string => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.test(value) ||
    Number.isNaN(Date.parse(value))
  ) {
    throw new ValidationError("MALFORMED", `${field} must be an RFC3339 timestamp`);
  }
  return value;
};

const ENUM = <T extends readonly string[]>(field: string, value: unknown, values: T): T[number] => {
  if (typeof value !== "string" || !values.includes(value)) {
    throw new ValidationError("MALFORMED", `${field} must be one of ${values.join(", ")}`);
  }
  return value as T[number];
};

const OPTIONAL_STRING = (field: string, value: unknown, max: number): string | undefined => {
  if (value === undefined) return undefined;
  return MAX_STRING(field, value, max, 0);
};

export class ValidationError extends Error {
  readonly code: ApiErrorCodeV1;
  constructor(code: ApiErrorCodeV1, message: string) {
    super(message);
    this.code = code;
    this.name = "ValidationError";
  }
}

function exactKeys(record: Record<string, unknown>, allowed: readonly string[], field: string): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      throw new ValidationError("MALFORMED", `${field}.${key} is not part of the contract (closed schema)`);
    }
  }
}

const PROVIDER_STATES = ["starting", "active", "degraded", "error", "disabled", "offline"] as const;
const COLLECTION_MODES = ["native_event", "flow_export", "replay", "polling_metadata", "simulated", "unavailable"] as const;
const COVERAGES = ["full", "partial", "unavailable", "unknown"] as const;
const SOURCE_TYPES = ["zeek", "ipfix", "pcap_replay", "synthetic"] as const;
const TRUTH_STATES = ["provider_observed", "simulated", "delayed", "partial"] as const;
const PROVENANCES = ["network_observed", "endpoint_observed", "correlated", "provider_verified", "inferred", "unknown"] as const;
const PROTOCOLS = ["tcp", "udp", "icmp", "other"] as const;
const DIRECTIONS = ["inbound", "outbound", "lateral", "unknown"] as const;
const RECORD_TYPES = ["flow", "dns", "tls", "asset", "detection", "sensor_health", "correlation"] as const;
const IDENTITY_STATES = ["verified", "stable_observed", "provisional", "ambiguous"] as const;
const CLASSIFICATIONS = ["workstation", "server", "gateway", "printer", "unknown"] as const;
const RELATED_STATES = ["provider_verified", "correlated", "inferred", "unknown"] as const;
const SEVERITIES = ["low", "medium", "high", "critical"] as const;
const COMPLETENESS = ["complete", "partial", "provider_limited", "simulated"] as const;
const CORRELATION_STATES = ["correlated", "provider_verified", "inferred", "unknown"] as const;
const CORRELATION_METHODS = ["exact_five_tuple_and_time", "ip_and_time", "asset_link", "manual", "none"] as const;

export function validateScope(value: unknown, field = "scope"): EntityScopeV1 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("MALFORMED", `${field} must be an object`);
  }
  const record = value as Record<string, unknown>;
  exactKeys(record, ["tenantId", "organizationId", "environmentId", "siteId", "workspaceId"], field);
  const scope: EntityScopeV1 = {
    tenantId: MAX_STRING(`${field}.tenantId`, record.tenantId, 160),
    organizationId: MAX_STRING(`${field}.organizationId`, record.organizationId, 160),
    environmentId: MAX_STRING(`${field}.environmentId`, record.environmentId, 160),
  };
  if (record.siteId !== undefined) scope.siteId = MAX_STRING(`${field}.siteId`, record.siteId, 160);
  if (record.workspaceId !== undefined) {
    scope.workspaceId = MAX_STRING(`${field}.workspaceId`, record.workspaceId, 160);
  }
  return scope;
}

function validateQuality(value: unknown, field: string): CanonicalNetworkRecordV1["quality"] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("MALFORMED", `${field} must be an object`);
  }
  const record = value as Record<string, unknown>;
  exactKeys(
    record,
    [
      "providerId", "providerState", "collectionMode", "coverage",
      "coverageScope", "lossCounter", "restartCounter", "observedAt",
    ],
    field,
  );
  return {
    providerId: MAX_STRING(`${field}.providerId`, record.providerId, 160),
    providerState: ENUM(`${field}.providerState`, record.providerState, PROVIDER_STATES),
    collectionMode: ENUM(`${field}.collectionMode`, record.collectionMode, COLLECTION_MODES),
    coverage: ENUM(`${field}.coverage`, record.coverage, COVERAGES),
    coverageScope: MAX_STRING(`${field}.coverageScope`, record.coverageScope, 256),
    lossCounter: INT(`${field}.lossCounter`, record.lossCounter, 0, Number.MAX_SAFE_INTEGER),
    restartCounter: INT(`${field}.restartCounter`, record.restartCounter, 0, Number.MAX_SAFE_INTEGER),
    observedAt: RFC3339(`${field}.observedAt`, record.observedAt),
  };
}

function validateEndpoint(value: unknown, field: string): EndpointV1 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("MALFORMED", `${field} must be an object`);
  }
  const record = value as Record<string, unknown>;
  exactKeys(record, ["ip", "port", "mac", "hostname", "zone"], field);
  const endpoint: EndpointV1 = {
    ip: MAX_STRING(`${field}.ip`, record.ip, 64, 2),
    port: INT(`${field}.port`, record.port, 0, 65535),
  };
  if (record.mac !== undefined) endpoint.mac = MAX_STRING(`${field}.mac`, record.mac, 32, 0);
  if (record.hostname !== undefined) endpoint.hostname = MAX_STRING(`${field}.hostname`, record.hostname, 253, 0);
  if (record.zone !== undefined) endpoint.zone = MAX_STRING(`${field}.zone`, record.zone, 160, 0);
  return endpoint;
}

function validateBase(value: Record<string, unknown>, recordType: string, allowed: readonly string[]): Omit<CanonicalNetworkRecordV1, keyof object> & Record<string, unknown> {
  exactKeys(value, [
    "schemaVersion", "recordType", "observationId", "sensorId", "scope",
    "sourceType", "sourceRecordId", "observedAt", "ingestedAt",
    "truthState", "provenance", "quality", ...allowed,
  ], recordType);
  const base = {
    schemaVersion: value.schemaVersion,
    observationId: MAX_STRING(`${recordType}.observationId`, value.observationId, 200, 8),
    sensorId: MAX_STRING(`${recordType}.sensorId`, value.sensorId, 200, 8),
    scope: validateScope(value.scope, `${recordType}.scope`),
    sourceType: ENUM(`${recordType}.sourceType`, value.sourceType, SOURCE_TYPES),
    sourceRecordId: MAX_STRING(`${recordType}.sourceRecordId`, value.sourceRecordId, 256),
    observedAt: RFC3339(`${recordType}.observedAt`, value.observedAt),
    ingestedAt: RFC3339(`${recordType}.ingestedAt`, value.ingestedAt),
    truthState: ENUM(`${recordType}.truthState`, value.truthState, TRUTH_STATES),
    provenance: ENUM(`${recordType}.provenance`, value.provenance, PROVENANCES),
    quality: validateQuality(value.quality, `${recordType}.quality`),
  };
  if (base.schemaVersion !== "1.0") {
    throw new ValidationError(
      "UNSUPPORTED_SCHEMA",
      `${recordType}.schemaVersion must be "1.0"`,
    );
  }
  if (value.recordType !== recordType) {
    throw new ValidationError("MALFORMED", `${recordType}.recordType mismatch`);
  }
  return base as never;
}

/** Validate one canonical record; unknown tags/fields are hard failures. */
export function validateRecord(value: unknown): CanonicalNetworkRecordV1 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("MALFORMED", "record must be an object");
  }
  const record = value as Record<string, unknown>;
  const recordType = ENUM("recordType", record.recordType, RECORD_TYPES);
  switch (recordType) {
    case "flow": {
      const base = validateBase(record, "flow", [
        "flowId", "source", "destination", "protocol", "applicationProtocol",
        "direction", "firstSeen", "lastSeen", "durationMilliseconds",
        "bytesSourceToDestination", "bytesDestinationToSource",
        "packetsSourceToDestination", "packetsDestinationToSource",
        "connectionState",
      ]);
      return {
        ...base,
        recordType: "flow",
        flowId: MAX_STRING("flow.flowId", record.flowId, 200, 8),
        source: validateEndpoint(record.source, "flow.source"),
        destination: validateEndpoint(record.destination, "flow.destination"),
        protocol: ENUM("flow.protocol", record.protocol, PROTOCOLS),
        applicationProtocol: OPTIONAL_STRING("flow.applicationProtocol", record.applicationProtocol, 80),
        direction: ENUM("flow.direction", record.direction, DIRECTIONS),
        firstSeen: RFC3339("flow.firstSeen", record.firstSeen),
        lastSeen: RFC3339("flow.lastSeen", record.lastSeen),
        durationMilliseconds: INT("flow.durationMilliseconds", record.durationMilliseconds, 0, Number.MAX_SAFE_INTEGER),
        bytesSourceToDestination: INT("flow.bytesSourceToDestination", record.bytesSourceToDestination, 0, Number.MAX_SAFE_INTEGER),
        bytesDestinationToSource: INT("flow.bytesDestinationToSource", record.bytesDestinationToSource, 0, Number.MAX_SAFE_INTEGER),
        packetsSourceToDestination: INT("flow.packetsSourceToDestination", record.packetsSourceToDestination, 0, Number.MAX_SAFE_INTEGER),
        packetsDestinationToSource: INT("flow.packetsDestinationToSource", record.packetsDestinationToSource, 0, Number.MAX_SAFE_INTEGER),
        connectionState: OPTIONAL_STRING("flow.connectionState", record.connectionState, 80),
      } as CanonicalNetworkRecordV1;
    }
    case "dns": {
      const base = validateBase(record, "dns", [
        "queryId", "client", "resolver", "queryName", "queryType",
        "responseCode", "answers", "authoritative", "latencyMilliseconds",
      ]);
      return {
        ...base,
        recordType: "dns",
        queryId: MAX_STRING("dns.queryId", record.queryId, 200, 0),
        client: validateEndpoint(record.client, "dns.client"),
        resolver: validateEndpoint(record.resolver, "dns.resolver"),
        queryName: MAX_STRING("dns.queryName", record.queryName, 253),
        queryType: MAX_STRING("dns.queryType", record.queryType, 32),
        responseCode: MAX_STRING("dns.responseCode", record.responseCode, 32),
        answers: MAX_ITEMS("dns.answers", record.answers, 64).map((answer, index) =>
          MAX_STRING(`dns.answers[${index}]`, answer, 512, 0),
        ),
        authoritative: record.authoritative === true,
        latencyMilliseconds:
          record.latencyMilliseconds === undefined
            ? undefined
            : INT("dns.latencyMilliseconds", record.latencyMilliseconds, 0, Number.MAX_SAFE_INTEGER),
      } as CanonicalNetworkRecordV1;
    }
    case "tls": {
      const base = validateBase(record, "tls", [
        "tlsId", "client", "server", "version", "serverName", "cipher",
        "certificateSha256", "certificateSubject", "certificateIssuer",
        "certificateNotBefore", "certificateNotAfter", "established",
      ]);
      const certificateSha256 = OPTIONAL_STRING("tls.certificateSha256", record.certificateSha256, 64);
      if (certificateSha256 !== undefined && !/^[a-f0-9]{64}$/.test(certificateSha256)) {
        throw new ValidationError("MALFORMED", "tls.certificateSha256 must be lowercase sha256 hex");
      }
      return {
        ...base,
        recordType: "tls",
        tlsId: MAX_STRING("tls.tlsId", record.tlsId, 200, 0),
        client: validateEndpoint(record.client, "tls.client"),
        server: validateEndpoint(record.server, "tls.server"),
        version: MAX_STRING("tls.version", record.version, 40, 0),
        serverName: OPTIONAL_STRING("tls.serverName", record.serverName, 253),
        cipher: OPTIONAL_STRING("tls.cipher", record.cipher, 120),
        certificateSha256,
        certificateSubject: OPTIONAL_STRING("tls.certificateSubject", record.certificateSubject, 512),
        certificateIssuer: OPTIONAL_STRING("tls.certificateIssuer", record.certificateIssuer, 512),
        certificateNotBefore: record.certificateNotBefore === undefined ? undefined : RFC3339("tls.certificateNotBefore", record.certificateNotBefore),
        certificateNotAfter: record.certificateNotAfter === undefined ? undefined : RFC3339("tls.certificateNotAfter", record.certificateNotAfter),
        established: record.established === true,
      } as CanonicalNetworkRecordV1;
    }
    case "asset": {
      const base = validateBase(record, "asset", [
        "assetId", "identityState", "classification", "classificationConfidence",
        "firstSeen", "lastSeen", "ipAddresses", "macAddresses", "hostnames",
        "observedServices", "protocols", "relatedEndpointId", "relatedEndpointState",
      ]);
      return {
        ...base,
        recordType: "asset",
        assetId: MAX_STRING("asset.assetId", record.assetId, 200, 0),
        identityState: ENUM("asset.identityState", record.identityState, IDENTITY_STATES),
        classification: ENUM("asset.classification", record.classification, CLASSIFICATIONS),
        classificationConfidence: INT("asset.classificationConfidence", record.classificationConfidence, 0, 100),
        firstSeen: RFC3339("asset.firstSeen", record.firstSeen),
        lastSeen: RFC3339("asset.lastSeen", record.lastSeen),
        ipAddresses: MAX_ITEMS("asset.ipAddresses", record.ipAddresses, 64).map((entry, index) => MAX_STRING(`asset.ipAddresses[${index}]`, entry, 64, 0)),
        macAddresses: MAX_ITEMS("asset.macAddresses", record.macAddresses, 16).map((entry, index) => MAX_STRING(`asset.macAddresses[${index}]`, entry, 32, 0)),
        hostnames: MAX_ITEMS("asset.hostnames", record.hostnames, 32).map((entry, index) => MAX_STRING(`asset.hostnames[${index}]`, entry, 253, 0)),
        observedServices: MAX_ITEMS("asset.observedServices", record.observedServices, 128).map((entry, index) => MAX_STRING(`asset.observedServices[${index}]`, entry, 120, 0)),
        protocols: MAX_ITEMS("asset.protocols", record.protocols, 64).map((entry, index) => MAX_STRING(`asset.protocols[${index}]`, entry, 40, 0)),
        relatedEndpointId: OPTIONAL_STRING("asset.relatedEndpointId", record.relatedEndpointId, 200),
        relatedEndpointState: ENUM("asset.relatedEndpointState", record.relatedEndpointState, RELATED_STATES),
      } as CanonicalNetworkRecordV1;
    }
    case "detection": {
      const base = validateBase(record, "detection", [
        "detectionId", "ruleId", "ruleVersion", "title", "severity", "score",
        "evidenceIds", "matchedFacts", "mitreTechniques", "completeness",
        "missingEvidence",
      ]);
      const evidenceIds = MAX_ITEMS("detection.evidenceIds", record.evidenceIds, 256);
      if (evidenceIds.length < 1) {
        throw new ValidationError("MALFORMED", "detection.evidenceIds requires at least one evidence id");
      }
      return {
        ...base,
        recordType: "detection",
        detectionId: MAX_STRING("detection.detectionId", record.detectionId, 200, 0),
        ruleId: MAX_STRING("detection.ruleId", record.ruleId, 160, 0),
        ruleVersion: MAX_STRING("detection.ruleVersion", record.ruleVersion, 40, 0),
        title: MAX_STRING("detection.title", record.title, 240, 0),
        severity: ENUM("detection.severity", record.severity, SEVERITIES),
        score: INT("detection.score", record.score, 0, 100),
        evidenceIds: evidenceIds.map((entry, index) => MAX_STRING(`detection.evidenceIds[${index}]`, entry, 200, 0)),
        matchedFacts: MAX_ITEMS("detection.matchedFacts", record.matchedFacts, 64).map((entry, index) => MAX_STRING(`detection.matchedFacts[${index}]`, entry, 512, 0)),
        mitreTechniques:
          record.mitreTechniques === undefined
            ? undefined
            : MAX_ITEMS("detection.mitreTechniques", record.mitreTechniques, 12).map((entry, index) => {
                const technique = MAX_STRING(`detection.mitreTechniques[${index}]`, entry, 9, 5);
                if (!/^T\d{4}(\.\d{3})?$/.test(technique)) {
                  throw new ValidationError("MALFORMED", `detection.mitreTechniques[${index}] must match T\\d{4}(\\.\\d{3})?`);
                }
                return technique;
              }),
        completeness: ENUM("detection.completeness", record.completeness, COMPLETENESS),
        missingEvidence: MAX_ITEMS("detection.missingEvidence", record.missingEvidence, 32).map((entry, index) => MAX_STRING(`detection.missingEvidence[${index}]`, entry, 200, 0)),
      } as CanonicalNetworkRecordV1;
    }
    case "sensor_health": {
      const base = validateBase(record, "sensor_health", [
        "capabilities", "sourceStates", "queueDepth", "queueUtilizationPercent",
        "parseFailures", "droppedRecords", "lastSourceRecordAt",
        "lastSuccessfulIngestAt", "clockSkewSeconds", "sensorVersion",
        "zeekVersion",
      ]);
      if (typeof record.sourceStates !== "object" || record.sourceStates === null || Array.isArray(record.sourceStates)) {
        throw new ValidationError("MALFORMED", "sensor_health.sourceStates must be an object");
      }
      const sourceStates: Record<string, (typeof PROVIDER_STATES)[number]> = {};
      for (const [source, state] of Object.entries(record.sourceStates)) {
        if (Object.keys(sourceStates).length >= 32) {
          throw new ValidationError("MALFORMED", "sensor_health.sourceStates exceeds 32 sources");
        }
        sourceStates[source] = ENUM("sensor_health.sourceStates", state, PROVIDER_STATES);
      }
      return {
        ...base,
        recordType: "sensor_health",
        capabilities: MAX_ITEMS("sensor_health.capabilities", record.capabilities, 64).map((entry, index) => MAX_STRING(`sensor_health.capabilities[${index}]`, entry, 160, 0)),
        sourceStates,
        queueDepth: INT("sensor_health.queueDepth", record.queueDepth, 0, Number.MAX_SAFE_INTEGER),
        queueUtilizationPercent: INT("sensor_health.queueUtilizationPercent", record.queueUtilizationPercent, 0, 100),
        parseFailures: INT("sensor_health.parseFailures", record.parseFailures, 0, Number.MAX_SAFE_INTEGER),
        droppedRecords: INT("sensor_health.droppedRecords", record.droppedRecords, 0, Number.MAX_SAFE_INTEGER),
        lastSourceRecordAt: RFC3339("sensor_health.lastSourceRecordAt", record.lastSourceRecordAt),
        lastSuccessfulIngestAt: RFC3339("sensor_health.lastSuccessfulIngestAt", record.lastSuccessfulIngestAt),
        clockSkewSeconds: INT("sensor_health.clockSkewSeconds", record.clockSkewSeconds, -86400 * 366, 86400 * 366),
        sensorVersion: MAX_STRING("sensor_health.sensorVersion", record.sensorVersion, 80, 0),
        zeekVersion: OPTIONAL_STRING("sensor_health.zeekVersion", record.zeekVersion, 80),
      } as CanonicalNetworkRecordV1;
    }
    case "correlation": {
      const base = validateBase(record, "correlation", [
        "correlationId", "networkObservationId", "endpointId", "deviceId",
        "userId", "processInstanceKey", "state", "method", "confidence",
        "evidenceIds", "windowStart", "windowEnd",
      ]);
      return {
        ...base,
        recordType: "correlation",
        correlationId: MAX_STRING("correlation.correlationId", record.correlationId, 200, 0),
        networkObservationId: MAX_STRING("correlation.networkObservationId", record.networkObservationId, 200, 0),
        endpointId: OPTIONAL_STRING("correlation.endpointId", record.endpointId, 200),
        deviceId: OPTIONAL_STRING("correlation.deviceId", record.deviceId, 200),
        userId: OPTIONAL_STRING("correlation.userId", record.userId, 200),
        processInstanceKey: OPTIONAL_STRING("correlation.processInstanceKey", record.processInstanceKey, 256),
        state: ENUM("correlation.state", record.state, CORRELATION_STATES),
        method: ENUM("correlation.method", record.method, CORRELATION_METHODS),
        confidence: INT("correlation.confidence", record.confidence, 0, 100),
        evidenceIds: MAX_ITEMS("correlation.evidenceIds", record.evidenceIds, 32).map((entry, index) => MAX_STRING(`correlation.evidenceIds[${index}]`, entry, 200, 0)),
        windowStart: RFC3339("correlation.windowStart", record.windowStart),
        windowEnd: RFC3339("correlation.windowEnd", record.windowEnd),
      } as CanonicalNetworkRecordV1;
    }
  }
}

/** Validate the producer batch envelope; also enforces the batch bound. */
export function validateEnvelope(value: unknown): NetworkObservationEnvelopeV1 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("MALFORMED", "envelope must be an object");
  }
  const record = value as Record<string, unknown>;
  exactKeys(record, ["schemaVersion", "batchId", "sensorId", "scope", "generatedAt", "observations"], "envelope");
  if (record.schemaVersion !== "1.0") {
    throw new ValidationError("UNSUPPORTED_SCHEMA", 'envelope.schemaVersion must be "1.0"');
  }
  const observations = MAX_ITEMS("envelope.observations", record.observations, 1000);
  return {
    schemaVersion: "1.0",
    batchId: MAX_STRING("envelope.batchId", record.batchId, 200, 8),
    sensorId: MAX_STRING("envelope.sensorId", record.sensorId, 200, 8),
    scope: validateScope(record.scope, "envelope.scope"),
    generatedAt: RFC3339("envelope.generatedAt", record.generatedAt),
    observations: observations.map((entry, index) => {
      try {
        return validateRecord(entry);
      } catch (error) {
        if (error instanceof ValidationError) {
          throw new ValidationError(error.code, `envelope.observations[${index}]: ${error.message}`);
        }
        throw error;
      }
    }),
  };
}

/** Authenticated scope must exactly match body scope (handoff §19). */
export function assertScopeMatch(authenticated: EntityScopeV1, body: EntityScopeV1): void {
  if (
    authenticated.tenantId !== body.tenantId ||
    authenticated.organizationId !== body.organizationId ||
    authenticated.environmentId !== body.environmentId
  ) {
    throw new ValidationError("SCOPE_MISMATCH", "body scope does not match authenticated credential scope");
  }
}

export { API_ERROR_CODES };
