"use client";

import { AlertTriangle, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { executeDeviceAction } from "@/services/device-actions.service";
import type { DeviceAction } from "@/types/device";

const actionCopy: Record<DeviceAction, { title: string; description: string; confirm: string; danger?: boolean }> = {
  scan: { title: "Run connection test", description: "Verify authenticated backend, policy and telemetry connectivity on the selected endpoint.", confirm: "Queue test" },
  isolate: { title: "Request device isolation", description: "Restrict network access while preserving communication with Insideer Eye management services.", confirm: "Prepare isolation", danger: true },
  release: { title: "Request device release", description: "Restore normal network access after an analyst confirms the device can safely return to service.", confirm: "Prepare release" },
  "collect-logs": { title: "Collect privacy-safe snapshot", description: "Collect Agent CPU, memory, queue depth, sensor state and integrity metadata. Screen, keyboard and raw file content are not collected.", confirm: "Collect snapshot" },
  "flush-queue": { title: "Flush telemetry queue", description: "Ask the authenticated Agent to upload queued privacy-safe telemetry immediately.", confirm: "Flush queue" },
  "restart-agent": { title: "Request endpoint agent restart", description: "Restart the Insideer Eye endpoint service and verify that heartbeat communication resumes.", confirm: "Prepare restart" },
  "request-update": { title: "Refresh endpoint policy", description: "Request the connected Agent to fetch and apply the latest dashboard-authored risk and command policy.", confirm: "Refresh policy" },
  "remote-session": { title: "Prepare remote session", description: "Create a remote-session request placeholder that requires explicit approval and reauthentication.", confirm: "Prepare session" },
  "assign-policy": { title: "Assign policy", description: "Prepare a policy assignment change. Policy simulation and approval will be required before enforcement.", confirm: "Prepare assignment" },
};

export function DeviceActionDialog({
  action,
  deviceIds,
  onClose,
  onComplete,
}: {
  action: DeviceAction | null;
  deviceIds: string[];
  onClose: () => void;
  onComplete: (message: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState("");
  if (!action) return null;
  const copy = actionCopy[action];

  async function submit() {
    setLoading(true);
    try {
      const result = await executeDeviceAction(action!, deviceIds, reason.trim());
      onComplete(result.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[150] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="device-action-title">
      <div className="w-full max-w-md rounded-2xl ie-outline bg-card shadow-2xl">
        <div className="flex items-start justify-between gap-4 ie-divider-bottom p-5">
          <div className="flex items-start gap-3">
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${copy.danger ? "bg-danger/10 text-danger" : "bg-primary/10 text-primary"}`}>{copy.danger ? <AlertTriangle className="size-5" /> : <ShieldCheck className="size-5" />}</span>
            <div><h2 id="device-action-title" className="text-base font-semibold">{copy.title}</h2><p className="mt-1 text-sm text-muted-foreground">{deviceIds.length} selected device{deviceIds.length === 1 ? "" : "s"}</p></div>
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close dialog"><X className="size-4" /></button>
        </div>
        <div className="p-5">
          <p className="text-sm leading-6 text-muted-foreground">{copy.description}</p>
          {copy.danger && <div className="mt-4 rounded-xl border border-danger/20 bg-danger/[0.055] p-3 text-sm leading-5 text-danger">This is a high-impact action. The request is prepared for approval, verification and audit; no real endpoint command is executed by this frontend.</div>}
          <label className="mt-4 block text-sm font-medium text-foreground" htmlFor="device-action-reason">Reason</label>
          <Input id="device-action-reason" className="mt-2" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain the operational or security reason" />
          <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={copy.danger ? "danger" : "primary"} onClick={submit} disabled={loading || reason.trim().length < 3}>{loading && <LoaderCircle className="animate-spin" />}{copy.confirm}</Button></div>
        </div>
      </div>
    </div>
  );
}
