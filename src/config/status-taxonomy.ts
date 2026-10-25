export const SECURITY_SEVERITY_LABELS = {
  informational: "Informational",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
} as const;

export const INCIDENT_WORKFLOW_LABELS = {
  new: "New",
  investigating: "Investigating",
  contained: "Contained",
  monitoring: "Monitoring",
  resolved: "Resolved",
  "false-positive": "False positive",
} as const;

export const COMMAND_STATE_LABELS = {
  queued: "Queued",
  approved: "Approved",
  running: "Running",
  sent: "Sent",
  acknowledged: "Acknowledged",
  executed: "Executed",
  verification_pending: "Verification pending",
  verified: "Verified",
  completed: "Completed",
  failed: "Failed",
  rejected: "Rejected",
  expired: "Expired",
  rolled_back: "Rolled back",
  canceled: "Canceled",
} as const;

export const HEALTH_STATE_LABELS = {
  healthy: "Healthy",
  attention: "Attention",
  degraded: "Degraded",
  offline: "Offline",
} as const;

export function humanizeStatus(value: string) {
  return value
    .replaceAll("_", " ")
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
