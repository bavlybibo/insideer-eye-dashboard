import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { DirectoryUser, EndpointActivitySummary } from "@/types/user-management";

export type WorkspaceTab =
  | "overview"
  | "processes"
  | "user-context"
  | "network"
  | "usb-files"
  | "registry"
  | "detection"
  | "investigation"
  | "exposure"
  | "enterprise"
  | "hunting"
  | "runtime-readiness"
  | "policy"
  | "telemetry";

export type EndpointSelection = {
  agent: ManagedAgentRecord;
  user?: DirectoryUser;
  activity?: EndpointActivitySummary;
};

export function relativeObserved(value?: string) {
  if (!value) return "Not observed";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return value;

  const delta = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function severityTone(severity?: string): "success" | "info" | "warning" | "danger" {
  if (severity === "critical" || severity === "high") return "danger";
  if (severity === "medium") return "warning";
  if (severity === "low") return "info";
  return "success";
}
