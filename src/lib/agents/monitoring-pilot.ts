import type { AgentPolicyDocument } from "@/types/agent-control-plane";

// This is an additional ceiling. Normal RBAC, enrollment tokens, mTLS and RLS still apply.
export function monitoringPilot() {
  return process.env.AGENT_PILOT_ROSTER !== undefined;
}

// Entries are public certificate fingerprints, never client keys. Reject the entire
// roster on ambiguity so two machines cannot share the same approved identity.
export function approvedWindowsHost(roster: string, fingerprint: string) {
  const names = new Set<string>();
  const fingerprints = new Set<string>();
  const entries = roster.split(",");
  if (entries.length > 10) return null;
  let selected: string | null = null;
  for (const entry of entries) {
    const match = /^([a-z0-9][a-z0-9-]{0,14})=([a-f0-9]{64})$/i.exec(entry.trim());
    if (!match) return null;
    const name = match[1].toLowerCase();
    const hash = match[2].toLowerCase();
    if (names.has(name) || fingerprints.has(hash)) return null;
    names.add(name);
    fingerprints.add(hash);
    if (fingerprint === hash) selected = name;
  }
  return selected;
}

export function allowedPilotRequest(method: string, path: string) {
  if (path.startsWith("/api/agent/")) {
    return method === "GET" ? path === "/api/agent/v1/policy"
      : method === "POST" && ["/api/agent/v1/enroll", "/api/agent/v1/heartbeat", "/api/agent/v1/events/batch"].includes(path);
  }
  if (method === "GET" || method === "HEAD") return true;
  if (method !== "POST") return false;
  return path.startsWith("/api/auth/") || path === "/api/agents/enrollments"
    || /^\/api\/agents\/enrollments\/[a-zA-Z0-9_-]+\/actions$/.test(path)
    || ["/api/internal/platform/runtime-heartbeat", "/api/internal/telemetry/recovery/run",
        "/api/internal/hunts/scheduled/run", "/api/internal/integrations/scheduled/run"].includes(path);
}

// Apply to the per-request policy before computing the ETag. Even an obsolete
// inventory record must not turn additional sensors or commands back on.
export function restrictToServiceHealth(policy: Pick<AgentPolicyDocument,
  "capabilities" | "privacy" | "sensitiveDataGuard" | "dashboardControls" | "deviceControls"
>) {
  const { capabilities, privacy, sensitiveDataGuard, dashboardControls, deviceControls } = policy;
  for (const key of Object.keys(capabilities)) {
    if (key !== "health") Object.assign(capabilities, { [key]: false });
  }
  privacy.collectClipboardMetadata = false;
  privacy.collectForegroundApplicationName = false;
  sensitiveDataGuard.enabled = false;
  deviceControls.observeUnknownUsbStorage = false;
  for (const key of Object.keys(dashboardControls)) {
    if (key.startsWith("allow")) Object.assign(dashboardControls, { [key]: false });
  }
}
