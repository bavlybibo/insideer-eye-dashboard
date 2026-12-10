import type { ReactNode } from "react";

import type { AgentCapabilityId } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

export type DetailTab = "overview" | "sensors" | "operations" | "activity" | "policy" | "commands" | "management" | "support" | "privacy";
export type ActivityFilter = "all" | "process" | "data" | "network" | "context" | "registry" | "health";

export const capabilityCopy: Partial<Record<AgentCapabilityId, { title: string; question: string; description: string }>> = {
  health: {
    title: "Agent health",
    question: "Can Backend Core trust the Agent service right now?",
    description: "Heartbeat freshness, resource use, restart count, clock skew and reported integrity form the operational health view.",
  },
  process_activity: {
    title: "Process activity",
    question: "Which process metadata is available for investigation?",
    description: "Process names, parents, hashes and privilege context are collected without requiring raw command-line content.",
  },
  data_movement: {
    title: "Data movement",
    question: "Can the platform connect file metadata with USB or cloud destinations?",
    description: "File classification, size, path hash and destination context support evidence without collecting file contents.",
  },
  network_attribution: {
    title: "Network attribution",
    question: "Which process contacted which destination?",
    description: "Destination metadata and process attribution are retained without packet capture or deep packet inspection.",
  },
  registry_activity: {
    title: "Registry activity",
    question: "Which security-relevant configuration changes were observed?",
    description: "Bounded registry change metadata supports persistence and policy investigations without collecting arbitrary registry contents.",
  },
  usb_port_monitoring: {
    title: "USB port monitoring",
    question: "Which USB devices were connected to or removed from this endpoint?",
    description: "Connection and removal metadata is recorded with hashed identifiers; raw serial numbers and device contents are not collected.",
  },
  foreground_activity: {
    title: "Foreground activity",
    question: "Which application held the interactive foreground?",
    description: "Application identity and transition timing support user-context correlation without recording screen contents or keystrokes.",
  },
  clipboard_activity: {
    title: "Clipboard activity",
    question: "When did clipboard metadata indicate a governed transfer boundary?",
    description: "The Agent reports bounded format, size and transition metadata without collecting clipboard content.",
  },
  removable_transfer_correlation: {
    title: "Removable transfer correlation",
    question: "Can file movement be correlated with removable-media presence?",
    description: "Timing, hashed identifiers and file metadata are correlated without collecting file contents or raw device serials.",
  },
  safe_commands: {
    title: "Safe commands",
    question: "Can a governed low-impact command be delivered and verified?",
    description: "Only governed typed operations are supported. Arbitrary shell, PowerShell and download-and-execute behavior are prohibited.",
  },
  session_presence: {
    title: "Windows session presence",
    question: "Who is logged on, connected, and locked on this endpoint?",
    description: "SCM session-change events are reconciled with WTS state. Passwords, input, screen, clipboard and browser content are never collected.",
  },
};

export function formatLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function Field({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="agent-detail-field">
      <dt>{label}</dt>
      <dd className={mono ? "font-mono break-all" : undefined}>{value}</dd>
    </div>
  );
}

export function eventCategory(event: NormalizedTelemetryEvent): Exclude<ActivityFilter, "all"> {
  if (["process_start", "process_stop", "application_usage"].includes(event.eventType)) return "process";
  if (["file_created", "file_modified", "file_write_access", "file_copied", "file_moved", "file_deleted", "file_uploaded", "bulk_directory_copy", "usb_connected", "usb_removed", "removable_storage_connected", "removable_storage_removed", "sensitive_data_guard_activity"].includes(event.eventType)) return "data";
  if (["network_connection", "network_listener", "dns_request", "cloud_application_access", "ai_application_access"].includes(event.eventType)) return "network";
  if (["foreground_application_changed", "clipboard_activity"].includes(event.eventType) || event.eventType.startsWith("session_")) return "context";
  if (event.eventType === "registry_persistence_change") return "registry";
  return "health";
}

export function eventSummary(event: NormalizedTelemetryEvent) {
  if (event.eventType === "file_write_access") return "Windows audit evidence of write-access use within configured paths. Completed file operations are separate evidence.";
  if (event.process?.name) return `${event.process.name}${event.process.parentName ? ` from ${event.process.parentName}` : ""}`;
  if (event.destination?.domain) return event.destination.domain;
  if (event.destination?.ip) return event.destination.ip;
  if (event.file?.classification) return `${event.file.classification} file metadata`;
  return event.source;
}
