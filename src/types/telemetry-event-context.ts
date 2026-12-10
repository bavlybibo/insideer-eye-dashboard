export type FileTelemetry = {
  name?: string;
  extension?: string;
  pathHash?: string;
  sha256?: string;
  classification?: "public" | "internal" | "confidential" | "restricted";
  sizeBytes?: number;
};

export type BehaviorTruthClass =
  | "AUTHORITATIVE_CURRENT"
  | "AUTHORITATIVE_EVENT"
  | "OBSERVED"
  | "CORRELATED"
  | "INFERRED"
  | "UNAVAILABLE";

export type BehaviorContextV1 = {
  schemaVersion: "1.0";
  provider: string;
  truthClass: BehaviorTruthClass;
  temporalClass: "CURRENT" | "HISTORY";
  operation: string;
  operationSemantics: "EXACT_TRANSFER" | "CORRELATED_TRANSFER" | "MOVE_RENAME" | "OBSERVED_WRITE" | "AUDITED_ACCESS_USED" | "UNKNOWN";
  pathExposure: "RAW_AUTHORIZED_PATH" | "REDACTED_PATH" | "HASHED_PATH" | "CLASSIFICATION_ONLY";
  sourcePathHash?: string;
  destinationPathHash?: string;
  fileIdentity?: {
    volumeIdentityHash?: string;
    nativeFileIdHash?: string;
    sha256?: string;
    sizeBytes?: number;
  };
  originEvidence?: {
    source: string;
    internetOriginMetadata: boolean;
    zoneId?: number;
    rawUrlsCollected: boolean;
  };
  correlation?: {
    reasons: string[];
    sourceEvidenceIds: string[];
    confidence?: number;
  };
  limitations: string[];
};

export type DestinationTelemetry = {
  domain?: string;
  ip?: string;
  localIp?: string;
  localPort?: number;
  remotePort?: number;
  protocol?: "tcp" | "udp" | string;
  direction?: "inbound" | "outbound" | "listener" | string;
  addressScope?: "loopback" | "private" | "link_local" | "public" | string;
  category?: string;
  approved?: boolean;
};

export type ProcessTelemetry = {
  entityId?: string;
  parentEntityId?: string;
  processInstanceKey?: string;
  parentPid?: number;
  startedAtEpochSeconds?: number;
  name?: string;
  pid?: number;
  pathHash?: string;
  sha256?: string;
  parentName?: string;
  commandCategory?: string;
  privileged?: boolean;
  signatureStatus?: string;
  publisher?: string;
  userSidHash?: string;
  sessionId?: number;
  foreground?: boolean;
};

export type UsbTelemetry = {
  deviceIdHash?: string;
  vendor?: string;
  product?: string;
  serialHash?: string;
  mountHash?: string;
  deviceClass?: string;
  isStorage?: boolean;
  approved?: boolean;
};

export type TelemetryJsonPrimitive = string | number | boolean | null;
export type TelemetryJsonValue = TelemetryJsonPrimitive | TelemetryJsonValue[] | { [key: string]: TelemetryJsonValue };

export type NormalizedEventDescriptor = {
  category: string;
  action: string;
  outcome: string;
  kind: string;
  producer: string;
  dataset: string;
};

export type TelemetryEntityIds = {
  device?: string;
  user?: string;
  process?: string;
  parentProcess?: string;
  file?: string;
  destination?: string;
  removableDevice?: string;
};

export type TelemetryCausality = {
  id: string;
  rootProcessEntityId?: string;
  parentEventId?: string;
  depth: number;
  signalCount: number;
  distinctCategories: number;
};

export type MitreTelemetryMapping = {
  techniqueId: string;
  techniqueName: string;
  tacticId: string;
  tacticName: string;
  confidence: number;
  evidenceBasis: string;
};
