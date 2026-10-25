"use client";

import { Input } from "@/components/ui/input";
import { PolicyToggleRow } from "@/features/policies/policy-toggle-row";
import type { AgentPolicyDocument } from "@/types/agent-control-plane";

const controls = [
  ["allowRunConnectionTest", "Connection test", "Control-plane reachability", false],
  ["allowCollectSnapshot", "Collect snapshot", "Privacy-safe endpoint state", false],
  ["allowCollectForensicPackage", "Forensic package", "Bounded privacy-safe forensic metadata package", false],
  ["allowRefreshPolicy", "Refresh policy", "Hot-apply the latest versioned policy document", false],
  ["allowFlushEventQueue", "Flush event queue", "Push integrity-chained queued telemetry", false],
  ["allowRestartAgent", "Restart Agent", "Controlled service/runtime restart", true],
  ["allowTerminateProcess", "Terminate process", "PID-only typed action; protected processes are refused", true],
  ["allowTerminateProcessTree", "Terminate process tree", "PID + start-time bounded tree response", true],
  ["allowLockWorkstation", "Lock workstation", "Windows lock request; no credential access", true],
  ["allowQuarantineFile", "Quarantine file", "Local quarantine with integrity metadata only", true],
  ["allowRestoreQuarantinedFile", "Restore quarantine", "Restore by governed quarantine identifier", true],
  ["allowBlockFileHash", "Block SHA-256", "Add a bounded local hash indicator", true],
  ["allowUnblockFileHash", "Unblock SHA-256", "Remove a previously governed hash indicator", true],
  ["allowIsolateProgramNetwork", "Isolate program", "Process-instance scoped network isolation", true],
  ["allowReleaseProgramNetwork", "Release program", "Reverse selective program isolation", true],
  ["allowRestrictUsbStorage", "Restrict USB storage", "USBSTOR policy containment; locally gated", true],
  ["allowRestoreUsbStorage", "Restore USB storage", "Restore captured USBSTOR state", true],
  ["allowSetRemovableReadOnly", "Removable read only", "Bounded removable-media write control", true],
  ["allowRestoreRemovableWriteAccess", "Restore removable writes", "Reverse removable read-only state", true],
  ["allowDisableUsbDevice", "Disable USB device", "Per-device action using Agent hash identity", true],
  ["allowEnableUsbDevice", "Enable USB device", "Reverse a governed per-device disable", true],
  ["allowIsolateNetwork", "Isolate network", "Outbound containment with Agent egress and fail-safe timer", true],
  ["allowReleaseNetwork", "Release network", "Restore captured Windows Firewall state", true],
] as const;

type DashboardControls = AgentPolicyDocument["dashboardControls"];
type ControlKey = (typeof controls)[number][0];

export function AgentPolicyResponseControls({
  controls: state,
  canManage,
  onChange,
}: {
  controls: DashboardControls;
  canManage: boolean;
  onChange: (next: DashboardControls) => void;
}) {
  function toggle(key: ControlKey | "requireReason" | "humanApprovalRequiredForContainment") {
    onChange({ ...state, [key]: !state[key] });
  }

  return (
    <div className="bg-card/90 p-5">
      <p className="text-sm font-semibold">Response & containment plane</p>
      <p className="mt-1 text-xs text-muted-foreground">
        All governed endpoint commands are typed and policy-gated. No remote shell, script or arbitrary command payload.
      </p>
      <div className="mt-3 grid gap-2">
        {controls.map(([key, label, detail, highImpact]) => (
          <PolicyToggleRow
            disabled={!canManage}
            enabled={state[key]}
            key={key}
            label={label}
            detail={detail}
            onClick={() => toggle(key)}
            tone={highImpact ? "danger" : "primary"}
          />
        ))}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <PolicyToggleRow
          disabled={!canManage}
          enabled={state.requireReason}
          label="Require operator reason"
          detail="Every remote action must carry an auditable reason"
          onClick={() => toggle("requireReason")}
        />
        <PolicyToggleRow
          disabled={!canManage}
          enabled={state.humanApprovalRequiredForContainment}
          label="Containment approval"
          detail="High-impact actions wait for administrator approval"
          onClick={() => toggle("humanApprovalRequiredForContainment")}
          tone="danger"
        />
      </div>
      <label className="mt-3 grid gap-2 rounded-xl border border-border/65 bg-background/25 p-3 text-xs">
        <span className="font-medium">Maximum command TTL</span>
        <Input
          disabled={!canManage}
          max="3600"
          min="60"
          onChange={(event) => onChange({ ...state, maximumCommandTtlSeconds: Number(event.target.value) })}
          type="number"
          value={state.maximumCommandTtlSeconds}
        />
        <small className="text-xs text-muted-foreground">
          60–3600 seconds. Server and Agent both enforce the acknowledged ceiling.
        </small>
      </label>
    </div>
  );
}
