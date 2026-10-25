import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent, TelemetrySeverity } from "@/types/insider-risk";
import type { AccessEvent } from "@/types/user-management";
import { linuxObservationLabel } from "@/lib/agents/provider-profile";

export const severityWeight: Record<TelemetrySeverity, number> = {
  informational: 0,
  low: 2,
  medium: 8,
  high: 18,
  critical: 30,
};

export function clamp(value: number, minimum = 0, maximum = 100) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function minutesSince(timestamp?: string) {
  if (!timestamp) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60_000));
}

export function relativeTime(timestamp?: string) {
  if (!timestamp) return "Not observed";
  const minutes = minutesSince(timestamp);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function humanizeIdentifier(value: string) {
  const withoutDomain = value.includes(":") ? (value.split(":").at(-1) ?? value) : value;
  return (
    withoutDomain
      .replace(/[._-]+/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ") || "Endpoint user"
  );
}

export function initials(value: string) {
  return (
    value
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "EU"
  );
}

export function safeEmail(userId: string) {
  const local =
    userId
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "endpoint-user";
  return `${local}@endpoint.local`;
}

export function metadataString(event: NormalizedTelemetryEvent, key: string) {
  const value = event.metadata[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function eventTitle(event: NormalizedTelemetryEvent) {
  const linuxLabel = linuxObservationLabel(event);
  if (linuxLabel) return linuxLabel;
  const alertTitle = metadataString(event, "alertTitle");
  if (alertTitle) return alertTitle;
  const labels: Record<string, string> = {
    process_start: "Application started",
    process_stop: "Application stopped",
    network_connection: "Network destination observed",
    network_listener: "Network listener observed",
    usb_connected: "USB device connected",
    usb_removed: "USB device removed",
    file_created: "File creation observed",
    file_modified: "File write observed",
    file_copied: "Removable-boundary file activity",
    file_moved: "File movement observed",
    file_deleted: "File deletion observed",
    file_uploaded: "File upload observed",
    bulk_directory_copy: "Burst file activity correlated",
    alert_raised: "Endpoint alert raised",
    agent_tampering: "Agent integrity alert",
    agent_tamper_detected: "Agent tamper detected",
    ai_application_access: "AI application access observed",
    sensitive_data_guard_activity: "Sensitive Data Guard activity",
    policy_violation: "Policy violation observed",
    foreground_application_changed: "Foreground application changed",
    clipboard_activity: "Clipboard metadata changed",
  };
  return labels[event.eventType] ?? event.eventType.replaceAll("_", " ");
}

export function eventDetail(event: NormalizedTelemetryEvent) {
  const alertSummary = metadataString(event, "alertSummary");
  if (alertSummary) return alertSummary;
  if (event.process?.name) {
    const parent = event.process.parentName ? ` · parent ${event.process.parentName}` : "";
    return `${event.process.name}${parent}`;
  }
  if (event.usb) {
    const label = [event.usb.vendor, event.usb.product].filter(Boolean).join(" ") || "Removable device";
    return `${label}${event.usb.approved === false ? " · not approved" : ""}`;
  }
  if (event.file) {
    const label =
      event.file.name ?? (event.file.extension ? `*.${event.file.extension.replace(/^\./, "")}` : "File metadata");
    const size = event.file.sizeBytes ? ` · ${Math.max(1, Math.round(event.file.sizeBytes / 1024))} KB` : "";
    return `${label}${size}${event.file.classification ? ` · ${event.file.classification}` : ""}`;
  }
  if (event.destination) {
    return [event.process?.name, event.destination.domain ?? event.destination.ip, event.destination.category]
      .filter(Boolean)
      .join(" → ");
  }
  return `Provider-observed ${event.eventType.replaceAll("_", " ")} metadata`;
}

export function eventTone(event: NormalizedTelemetryEvent): AccessEvent["tone"] {
  if (event.severity === "critical") return "danger";
  if (event.severity === "high" || event.severity === "medium") return "warning";
  if (event.eventType === "process_stop" || event.eventType === "usb_removed") return "info";
  return "success";
}

export function eventLocation(event: NormalizedTelemetryEvent, agents: ManagedAgentRecord[]) {
  const agent = agents.find((item) => item.deviceId === event.deviceId);
  return agent ? `${agent.hostname} · ${agent.siteName}` : (metadataString(event, "hostname") ?? "Managed endpoint");
}
