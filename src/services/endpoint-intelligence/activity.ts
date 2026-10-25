import "server-only";
import { linuxProcessObservationIdentity } from "@/lib/agents/process-observation-identity";
import { linuxObservationLabel } from "@/lib/agents/provider-profile";

import { eventDetail, eventTitle, metadataString } from "@/services/endpoint-intelligence/presentation";
import { isAgentSelfNoise, isExplicitDetectionEvent } from "@/services/endpoint-intelligence/risk";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EndpointActivitySummary } from "@/types/user-management";

function metadataNumber(event: NormalizedTelemetryEvent, key: string) {
  const value = event.metadata[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function currentProcesses(events: NormalizedTelemetryEvent[]): EndpointActivitySummary["currentProcesses"] {
  const latest = new Map<string, NormalizedTelemetryEvent>();
  const identities = new Map<string, ReturnType<typeof linuxProcessObservationIdentity>>();
  for (const event of events) {
    if (!["process_start", "process_stop"].includes(event.eventType)) continue;
    const linuxIdentity = linuxProcessObservationIdentity(event.metadata, event.process?.pid);
    const linux = event.metadata.providerIdentity === "LINUX_AGENT";
    if (
      (event.truthState !== "provider_observed" && !(linuxIdentity && event.truthState === "partial")) ||
      !["process_start", "process_stop"].includes(event.eventType) ||
      !event.process?.name ||
      (linux && !linuxIdentity) ||
      isAgentSelfNoise(event)
    )
      continue;
    const key = linuxIdentity
      ? `linux:${event.deviceId}:${linuxIdentity.bootIdentity}:${linuxIdentity.pid}:${linuxIdentity.startIdentity.value}`
      : event.process.pid ? `${event.process.pid}` : event.process.name.toLowerCase();
    if (!latest.has(key)) { latest.set(key, event); identities.set(event.eventId, linuxIdentity); }
  }
  return [...latest.values()]
    .filter((event) => event.eventType === "process_start")
    .map((event) => ({
      name: event.process?.name ?? "Unknown process",
      pid: event.process?.pid,
      instanceIdentity: identities.get(event.eventId),
      providerIdentity: event.metadata.providerIdentity === "LINUX_AGENT" ? "LINUX_AGENT" as const : undefined,
      startedAtEpochSeconds: event.process?.startedAtEpochSeconds,
      entityId: event.process?.entityId ?? event.entityIds?.process,
      parentEntityId: event.process?.parentEntityId ?? event.entityIds?.parentProcess,
      parentName: event.process?.parentName,
      privileged: event.process?.privileged === true,
      sha256: event.process?.sha256,
      signatureStatus: event.process?.signatureStatus,
      publisher: event.process?.publisher,
      userSidHash: event.process?.userSidHash,
      sessionId: event.process?.sessionId,
      foreground: event.process?.foreground,
      observedAt: event.occurredAt,
      confidence: event.confidence,
    }));
}

function currentUsb(events: NormalizedTelemetryEvent[]): EndpointActivitySummary["usbDevices"] {
  const latest = new Map<string, NormalizedTelemetryEvent>();
  for (const event of events) {
    if (!["usb_connected", "usb_removed"].includes(event.eventType)) continue;
    const key = event.usb?.deviceIdHash ?? event.usb?.serialHash ?? event.usb?.mountHash ?? event.correlationId;
    if (!latest.has(key)) latest.set(key, event);
  }
  return [...latest.entries()].slice(0, 30).map(([id, event]) => ({
    id,
    vendor: event.usb?.vendor,
    product: event.usb?.product,
    mountHash: event.usb?.mountHash,
    deviceClass: event.usb?.deviceClass,
    isStorage: event.usb?.isStorage,
    approved: event.usb?.approved,
    state: event.eventType === "usb_connected" ? "connected" : "removed",
    observedAt: event.occurredAt,
  }));
}

function currentForeground(events: NormalizedTelemetryEvent[]): EndpointActivitySummary["foregroundApplication"] {
  const event = events.find((item) => item.eventType === "foreground_application_changed");
  if (!event) return undefined;
  const processName = event.process?.name ?? metadataString(event, "processName");
  if (!processName) return undefined;
  return {
    processName,
    pid: event.process?.pid ?? metadataNumber(event, "pid"),
    activeSince: metadataString(event, "activeSince") ?? event.occurredAt,
    switchCount: metadataNumber(event, "switchCount"),
    observedAt: event.occurredAt,
  };
}

function currentClipboard(events: NormalizedTelemetryEvent[]): EndpointActivitySummary["clipboardActivity"] {
  const event = events.find((item) => item.eventType === "clipboard_activity");
  if (!event) return undefined;
  return {
    sourceProcess: event.process?.name ?? metadataString(event, "sourceProcess"),
    formatCategory: metadataString(event, "formatCategory"),
    changeCount: metadataNumber(event, "changeCount"),
    contentCollected: false,
    observedAt: event.occurredAt,
  };
}

function currentSessions(events: NormalizedTelemetryEvent[]): EndpointActivitySummary["sessions"] {
  const latest = new Map<number, NormalizedTelemetryEvent>();
  for (const event of events) {
    if (!event.eventType.startsWith("session_")) continue;
    const sessionId = metadataNumber(event, "sessionId");
    if (sessionId === undefined || latest.has(sessionId)) continue;
    latest.set(sessionId, event);
  }
  return [...latest.entries()]
    .filter(([, event]) => !["session_logoff", "session_terminated"].includes(event.eventType))
    .map(([sessionId, event]) => ({
      sessionId,
      resolvedUser: metadataString(event, "resolvedUser"),
      sessionType: metadataString(event, "sessionType"),
      connectionState: metadataString(event, "connectionState"),
      lockState: metadataString(event, "lockState"),
      lastTransition: metadataString(event, "transition") ?? event.eventType,
      observedAt: event.occurredAt,
    }));
}

export function buildEndpointActivity(events: NormalizedTelemetryEvent[]): EndpointActivitySummary {
  const sorted = [...events].sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
  const alerts = sorted.filter((event) => !isAgentSelfNoise(event) && isExplicitDetectionEvent(event));
  const processes = currentProcesses(sorted);
  const usbDevices = currentUsb(sorted);
  const foregroundApplication = currentForeground(sorted);
  const clipboardActivity = currentClipboard(sorted);
  const sessions = currentSessions(sorted);
  const timelineTypes = new Set([
    "session_logon",
    "session_logoff",
    "session_lock",
    "session_unlock",
    "session_console_connect",
    "session_console_disconnect",
    "session_remote_connect",
    "session_remote_disconnect",
    "session_created",
    "session_terminated",
    "session_state_changed",
    "foreground_application_changed",
    "process_start",
    "process_stop",
    "usb_connected",
    "usb_removed",
    "removable_storage_connected",
    "removable_storage_removed",
    "network_connection",
    "network_listener",
    "alert_raised",
    "detection_evidence",
    "policy_violation",
    "response_command_result",
  ]);
  const operationalTimeline = sorted
    .filter((event) => timelineTypes.has(event.eventType) || event.eventType.startsWith("file_"))
    .slice(0, 100)
    .map((event) => ({
      id: event.eventId,
      eventType: event.eventType,
      title: eventTitle(event),
      detail: eventDetail(event),
      observedAt: event.occurredAt,
      provenance: event.normalized?.producer ?? event.source,
      truthState: event.truthState,
      behaviorTruthClass: event.behavior?.truthClass,
    }));
  const fileOperations = sorted
    .filter((event) => event.eventType.startsWith("file_") || event.eventType === "bulk_directory_copy")
    .slice(0, 50)
    .map((event) => ({
      id: event.eventId,
      operation: event.eventType,
      observationLabel: linuxObservationLabel(event),
      name: event.file?.name,
      extension: event.file?.extension,
      pathHash: event.file?.pathHash,
      sha256: event.file?.sha256,
      classification: event.file?.classification,
      sizeBytes: event.file?.sizeBytes,
      boundary: metadataString(event, "boundary"),
      transferDirection: metadataString(event, "transferDirection"),
      usbDeviceHash: event.usb?.deviceIdHash ?? metadataString(event, "usbDeviceHash"),
      truthClass: event.behavior?.truthClass,
      operationSemantics: event.behavior?.operationSemantics,
      provider: event.behavior?.provider,
      observationProvider: metadataString(event, "provider"),
      copyCausality: metadataString(event, "copyCausality"),
      removableDeviceIdentity: metadataString(event, "removableDeviceIdentity"),
      internetOriginMetadata: event.behavior?.originEvidence?.internetOriginMetadata,
      zoneId: event.behavior?.originEvidence?.zoneId,
      nativeFileIdHash: event.behavior?.fileIdentity?.nativeFileIdHash,
      observedAt: event.occurredAt,
    }));
  const networkConnections = sorted
    .filter((event) => event.eventType === "network_connection" || event.eventType === "network_listener")
    .map((event) => ({
      id: event.eventId,
      processName: event.process?.name,
      pid: event.process?.pid,
      destination:
        event.eventType === "network_listener"
          ? `${event.destination?.localIp ?? "0.0.0.0"}:${event.destination?.localPort ?? "?"}`
          : `${event.destination?.domain ?? event.destination?.ip ?? "Unknown destination"}${event.destination?.remotePort ? `:${event.destination.remotePort}` : ""}`,
      localIp: event.destination?.localIp,
      localPort: event.destination?.localPort,
      remotePort: event.destination?.remotePort,
      protocol: event.destination?.protocol,
      provenance: event.metadata.providerIdentity === "LINUX_AGENT" ? "AGENT_DERIVED" as const : undefined,
      observationLabel: linuxObservationLabel(event),
      provider: metadataString(event, "provider"),
      direction: event.destination?.direction,
      addressScope: event.destination?.addressScope,
      category: event.destination?.category,
      approved: event.destination?.approved,
      state: event.eventType === "network_listener" || event.destination?.direction === "listener" ? ("listener" as const) : ("connection" as const),
      observedAt: event.occurredAt,
    }));
  return {
    truthState: "provider_observed",
    observedAt: sorted[0]?.occurredAt ?? new Date().toISOString(),
    foregroundApplication,
    clipboardActivity,
    sessions,
    operationalTimeline,
    currentProcesses: processes,
    usbDevices,
    fileOperations,
    networkConnections,
    alerts: alerts.slice(0, 30).map((event) => ({
      id: event.eventId,
      title: eventTitle(event),
      summary: eventDetail(event),
      severity: event.severity,
      observedAt: event.occurredAt,
      correlationId: event.correlationId,
    })),
    counts: {
      events: sorted.length,
      activeProcesses: processes.length,
      connectedUsbDevices: usbDevices.filter((item) => item.state === "connected").length,
      fileOperations: fileOperations.length,
      networkConnections: networkConnections.filter((item) => item.state === "connection").length,
      networkListeners: networkConnections.filter((item) => item.state === "listener").length,
      foregroundSwitches: sorted.filter((event) => event.eventType === "foreground_application_changed").length,
      clipboardChanges: sorted.filter((event) => event.eventType === "clipboard_activity").length,
      alerts: alerts.length,
    },
  };
}
