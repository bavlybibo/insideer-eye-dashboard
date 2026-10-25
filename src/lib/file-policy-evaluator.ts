import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type {
  FilePolicy,
  FilePolicyAction,
  FilePolicyCondition,
  FilePolicyConditionKind,
  FilePolicyConditionReadiness,
  FilePolicyReadiness,
} from "@/types/file-policy";

const fileEventTypes = new Set([
  "file_created", "file_modified", "file_copied", "file_moved", "file_deleted", "file_uploaded", "bulk_directory_copy",
]);

function unsupported(kind: FilePolicyConditionKind, limitation: string): FilePolicyConditionReadiness {
  return {
    kind, support: "UNSUPPORTED", provider: "unavailable", truthClass: "UNAVAILABLE",
    matchingPrecision: "Unavailable", runtimeCost: "low", privacyImpact: "No unsupported data is collected.",
    enforcementCapability: "Unavailable", rollbackCapability: "Not applicable", verificationCapability: "Unavailable", limitation,
  };
}

export const FILE_POLICY_CONDITION_READINESS: Record<FilePolicyConditionKind, FilePolicyConditionReadiness> = {
  sha256: {
    kind: "sha256", support: "SUPPORTED_AUTHORITATIVE", provider: "filesystem/removable content hash",
    truthClass: "AUTHORITATIVE_EVENT", matchingPrecision: "Exact SHA-256 when the bounded provider emits a hash",
    runtimeCost: "bounded", privacyImpact: "Content is hashed locally; content is not collected.",
    enforcementCapability: "Audit, alert and hash blocking when the event carries SHA-256.",
    rollbackCapability: "Remove the governed hash indicator.", verificationCapability: "Agent command receipt plus exact SHA-256.",
  },
  file_identity: {
    kind: "file_identity", support: "SUPPORTED_AUTHORITATIVE", provider: "filesystem file identity",
    truthClass: "AUTHORITATIVE_EVENT", matchingPrecision: "Exact volume/native file identity hash when available",
    runtimeCost: "low", privacyImpact: "Only privacy-safe identity hashes are retained.",
    enforcementCapability: "Audit and alert; identity alone is not an executable path.",
    rollbackCapability: "No endpoint mutation is performed.", verificationCapability: "Match receipt references the source event.",
  },
  path_hash: {
    kind: "path_hash", support: "SUPPORTED_OBSERVED", provider: "filesystem watcher",
    truthClass: "OBSERVED", matchingPrecision: "Exact equality against an authorized path hash",
    runtimeCost: "low", privacyImpact: "Raw path is not required or exposed.",
    enforcementCapability: "Audit and alert only.", rollbackCapability: "No endpoint mutation is performed.",
    verificationCapability: "Match receipt references the observed path hash.",
  },
  motw_zone: {
    kind: "motw_zone", support: "SUPPORTED_AUTHORITATIVE", provider: "Windows Zone.Identifier ADS",
    truthClass: "AUTHORITATIVE_EVENT", matchingPrecision: "Exact ZoneId metadata match",
    runtimeCost: "low", privacyImpact: "Raw source URL is never collected.",
    enforcementCapability: "Audit, alert, or hash blocking when SHA-256 is also present.",
    rollbackCapability: "Remove the governed hash indicator when used.", verificationCapability: "ZoneId evidence plus command receipt.",
  },
  extension: {
    kind: "extension", support: "SUPPORTED_OBSERVED", provider: "filesystem/removable watcher",
    truthClass: "OBSERVED", matchingPrecision: "Case-insensitive extension equality",
    runtimeCost: "low", privacyImpact: "Extension only; no raw content.", enforcementCapability: "Audit and alert only.",
    rollbackCapability: "No endpoint mutation is performed.", verificationCapability: "Observed extension in the source event.",
  },
  removable_destination: {
    kind: "removable_destination", support: "SUPPORTED_CORRELATED", provider: "removable volume watcher",
    truthClass: "CORRELATED", matchingPrecision: "Destination activity inside an authoritative current removable mount",
    runtimeCost: "low", privacyImpact: "Mount and device identifiers remain hashed.",
    enforcementCapability: "Audit, alert, or governed removable read-only action.",
    rollbackCapability: "Restore removable write access.", verificationCapability: "Correlation reasons plus Agent command receipt.",
    limitation: "Destination observation does not prove exact source-to-destination copy causality.",
  },
  usb_device_identity: {
    kind: "usb_device_identity", support: "SUPPORTED_CORRELATED", provider: "removable inventory + file event",
    truthClass: "CORRELATED", matchingPrecision: "Exact hashed device or serial identity on a correlated file event",
    runtimeCost: "low", privacyImpact: "Device and serial identifiers remain hashed.",
    enforcementCapability: "Audit, alert, or governed removable read-only action.",
    rollbackCapability: "Restore removable write access.", verificationCapability: "Device identity plus Agent command receipt.",
  },
  endpoint: {
    kind: "endpoint", support: "SUPPORTED_AUTHORITATIVE", provider: "authenticated Agent scope",
    truthClass: "SCOPE_AUTHORITY", matchingPrecision: "Exact authenticated Agent or device scope",
    runtimeCost: "low", privacyImpact: "Operational endpoint identifier only.",
    enforcementCapability: "Scopes another supported condition/action; not a standalone file claim.",
    rollbackCapability: "Remove the endpoint from policy scope.", verificationCapability: "Authenticated Agent identity.",
  },
  file_open: unsupported("file_open", "The P0 provider does not observe file-open operations."),
  download_url: unsupported("download_url", "MOTW may prove internet-origin metadata, not the source URL or browser causality."),
  exact_copy: unsupported("exact_copy", "Destination observation/correlation does not prove an exact source-to-destination copy."),
  user_file_causality: unsupported("user_file_causality", "File-event session/user attribution is not resolved."),
  process_file_causality: unsupported("process_file_causality", "File-event process attribution is not resolved."),
};

const nonEnforceableActions = new Set<FilePolicyAction>(["quarantine", "deny_removable_storage"]);

export function readinessForPolicy(policy: Pick<FilePolicy, "conditions" | "action" | "state" | "mode">): FilePolicyReadiness {
  const conditions = policy.conditions.map((condition) => FILE_POLICY_CONDITION_READINESS[condition.kind]);
  const limitations = conditions.flatMap((condition) => condition.limitation ? [condition.limitation] : []);
  const configured = policy.conditions.length > 0;
  const matchable = configured && conditions.every((condition) => condition.support !== "UNSUPPORTED");
  const actionSupported = !nonEnforceableActions.has(policy.action);
  if (policy.action === "quarantine") limitations.push("Automatic quarantine is unavailable because file events do not expose an authorized raw path.");
  if (policy.action === "deny_removable_storage") limitations.push("Broad removable-storage denial is not an automatic File Policy V1 action.");
  const providerReady = matchable;
  const enforcementReady = matchable && actionSupported;
  const state = !configured || !matchable ? "UNAVAILABLE"
    : policy.state === "invalid" ? "DEGRADED"
    : policy.mode === "preview" ? "MATCHABLE"
    : enforcementReady ? "ENFORCEMENT_READY" : "DEGRADED";
  return {
    state, configured, matchable, providerReady, enforcementReady,
    verification: policy.action === "block_hash" || policy.action === "removable_read_only"
      ? "Terminal Agent command receipt and exact target evidence" : "Persisted policy match bound to the source event",
    rollback: policy.action === "block_hash" ? "Unblock the exact SHA-256"
      : policy.action === "removable_read_only" ? "Restore removable write access" : "No endpoint mutation",
    limitations, conditions,
  };
}

function normalized(values: string[]) {
  return new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean));
}

function conditionMatches(condition: FilePolicyCondition, event: NormalizedTelemetryEvent, agentId: string) {
  const values = normalized(condition.values);
  const behavior = event.behavior;
  switch (condition.kind) {
    case "sha256":
      return [event.file?.sha256, behavior?.fileIdentity?.sha256].some((value) => Boolean(value && values.has(value.toLowerCase())));
    case "file_identity":
      return [behavior?.fileIdentity?.volumeIdentityHash, behavior?.fileIdentity?.nativeFileIdHash]
        .some((value) => Boolean(value && values.has(value.toLowerCase())));
    case "path_hash":
      return [event.file?.pathHash, behavior?.sourcePathHash, behavior?.destinationPathHash]
        .some((value) => Boolean(value && values.has(value.toLowerCase())));
    case "motw_zone":
      return behavior?.originEvidence?.zoneId !== undefined && values.has(String(behavior.originEvidence.zoneId));
    case "extension":
      return Boolean(event.file?.extension && values.has(event.file.extension.replace(/^\./, "").toLowerCase()));
    case "removable_destination":
      return behavior?.operationSemantics === "CORRELATED_TRANSFER" && event.usb?.isStorage === true;
    case "usb_device_identity":
      return [event.usb?.deviceIdHash, event.usb?.serialHash].some((value) => Boolean(value && values.has(value.toLowerCase())));
    case "endpoint":
      return values.has(agentId.toLowerCase()) || Boolean(event.deviceId && values.has(event.deviceId.toLowerCase()));
    default:
      return false;
  }
}

export function evaluateFilePolicy(policy: FilePolicy, event: NormalizedTelemetryEvent, agentId: string) {
  if (policy.state !== "enabled" || !fileEventTypes.has(event.eventType)) return { matched: false, reasons: [] as string[] };
  if (policy.endpointIds.length && !policy.endpointIds.some((id) => id === agentId || id === event.deviceId)) {
    return { matched: false, reasons: [] as string[] };
  }
  const readiness = readinessForPolicy(policy);
  if (!readiness.matchable) return { matched: false, reasons: [] as string[] };
  const reasons = policy.conditions.filter((condition) => conditionMatches(condition, event, agentId)).map((condition) => condition.kind);
  return { matched: reasons.length === policy.conditions.length, reasons };
}

