import { Activity, Signal, ShieldCheck } from "lucide-react";
import type { ManagedAgent } from "@/types/agent-management";

// Legacy records can contain an audit actor digest in place of an assigned owner.
export function assignmentLabel(owner?: string) {
  return !owner || /^(?:sha256:)?[a-f0-9]{64}$/i.test(owner) ? "No verified assignment" : owner;
}

export const focusLabels = {
  all: "All endpoints",
  stale: "Missing heartbeat",
  queue: "Pending delivery",
  providers: "Provider issues",
  policy: "Policy outstanding",
} as const;
export type DeliveryFocus = keyof typeof focusLabels;

export function inFocus(row: ManagedAgent, focus: DeliveryFocus, freshness: number) {
  switch (focus) {
    case "stale": return row.heartbeatAgeSeconds === undefined || row.heartbeatAgeSeconds > freshness;
    case "queue": return row.queuedTelemetryEvents > 0;
    case "providers": return Boolean(row.sensorStates?.some((sensor) => ["degraded", "error"].includes(sensor.state)));
    case "policy": return row.policyState !== "acknowledged";
    default: return true;
  }
}

export function DeliveryFilters({ rows, focus, choose, freshness }: {
  rows: ManagedAgent[]; focus: DeliveryFocus; choose: (focus: DeliveryFocus) => void; freshness: number;
}) {
  return <div className="ops-filters" role="group" aria-label="Delivery and collection filters">
    {(Object.keys(focusLabels) as DeliveryFocus[]).map((key) => (
      <button key={key} type="button" aria-pressed={key === focus} onClick={() => choose(key)}>
        {focusLabels[key]} <b>{rows.filter((row) => inFocus(row,key,freshness)).length}</b>
      </button>
    ))}
  </div>;
}

export function DeliverySignals({ row, freshness }: { row: ManagedAgent; freshness: number }) {
  const stale = inFocus(row, "stale", freshness);
  const seconds = row.heartbeatAgeSeconds;
  const ago = seconds === undefined ? "No heartbeat" : seconds < 120 ? seconds + "s ago"
    : seconds < 7200 ? Math.floor(seconds / 60) + "m ago" : seconds < 86400 ? Math.floor(seconds / 3600) + "h ago" : Math.floor(seconds / 86400) + "d ago";
  const queue = row.queuedTelemetryEvents;
  const delivery = row.telemetryState === "disabled" ? "Disabled"
    : !row.lastHeartbeatAt ? "Waiting for first report"
    : stale ? "Last report"
    : row.telemetryState === "streaming" ? "Receiving"
    : row.lastError ? "Delivery issue"
    : queue ? "Awaiting receipt"
    : row.telemetryLastEventAt ? "No recent evidence" : "No delivery observed";
  return <div className="agent-table-signal-stack grid gap-1.5 text-sm text-muted-foreground">
    <span title={row.lastHeartbeatAt} data-tone={stale ? "attention" : "current"}><Signal /> {ago}</span>
    <span title={row.telemetryLastEventAt ? "Last event " + row.telemetryLastEventAt : "No confirmed event"}>
      <Activity /> {delivery}{row.lastHeartbeatAt ? " · " + queue.toLocaleString() + " queued" : ""}
    </span>
    <span><ShieldCheck /> Policy {row.policyState.replaceAll("_", " ")}</span>
  </div>;
}
