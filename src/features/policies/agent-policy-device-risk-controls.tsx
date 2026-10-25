"use client";

import { useState } from "react";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PolicyToggleRow } from "@/features/policies/policy-toggle-row";
import type { AgentPolicyDocument } from "@/types/agent-control-plane";

const ruleCatalog = [
  ["IE-INT-001", "Agent tampering"],
  ["IE-INT-002", "Queue integrity warning"],
  ["IE-PROC-101", "Office child process"],
  ["IE-PROC-102", "Sensitive execution utility"],
  ["IE-NET-201", "Unapproved destination"],
  ["IE-NET-202", "Sensitive process to destination"],
  ["IE-USB-301", "Unapproved removable device"],
  ["IE-DATA-401", "Sensitive data movement"],
  ["IE-DATA-402", "Folder-level file burst"],
  ["IE-DATA-403", "High-risk file type movement"],
  ["IE-DATA-404", "Large data movement"],
  ["IE-POL-501", "Endpoint policy violation"],
  ["IE-HEALTH-601", "Agent service interruption"],
] as const;

type DeviceControls = AgentPolicyDocument["deviceControls"];
type RiskControls = AgentPolicyDocument["risk"];

export function AgentPolicyDeviceRiskControls({
  canManage,
  deviceControls,
  risk,
  onDeviceChange,
  onRiskChange,
}: {
  canManage: boolean;
  deviceControls: DeviceControls;
  risk: RiskControls;
  onDeviceChange: (next: DeviceControls) => void;
  onRiskChange: (next: RiskControls) => void;
}) {
  const [usbHash, setUsbHash] = useState("");

  function addUsbHash() {
    const normalized = usbHash.trim().toLowerCase();
    if (!/^[a-f0-9]{32,128}$/.test(normalized)) return;
    onDeviceChange({
      ...deviceControls,
      approvedUsbDeviceHashes: [...new Set([...deviceControls.approvedUsbDeviceHashes, normalized])],
    });
    setUsbHash("");
  }

  function toggleDevice(
    key: "observeUnknownUsbStorage" | "allowRemovableReadOnly" | "allowPerDeviceUsbControl" | "blockUnknownUsbStorage",
  ) {
    onDeviceChange({ ...deviceControls, [key]: !deviceControls[key] });
  }

  function setRuleMode(id: string, mode: AgentPolicyDocument["risk"]["ruleModes"][string]) {
    onRiskChange({
      ...risk,
      ruleModes: { ...risk.ruleModes, [id]: mode },
      ruleOverrides: { ...risk.ruleOverrides, [id]: mode !== "disabled" },
    });
  }

  return (
    <div className="grid gap-px border-t border-border/65 bg-border/45 xl:grid-cols-[1fr_1fr]">
      <div className="bg-card/90 p-5">
        <p className="text-sm font-semibold">USB trust & device control</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Approve privacy-safe device hashes and govern removable/per-device response.
        </p>
        <div className="mt-3 flex gap-2">
          <Input
            disabled={!canManage}
            onChange={(event) => setUsbHash(event.target.value)}
            placeholder="Device hash (hex)"
            value={usbHash}
          />
          <Button disabled={!canManage || !usbHash.trim()} onClick={addUsbHash} type="button" variant="outline">
            Add
          </Button>
        </div>
        <div className="mt-3 max-h-40 space-y-1 overflow-y-auto">
          {deviceControls.approvedUsbDeviceHashes.length ? (
            deviceControls.approvedUsbDeviceHashes.map((hash) => (
              <div
                className="flex items-center justify-between gap-2 rounded-lg border border-border/55 bg-background/30 px-3 py-2"
                key={hash}
              >
                <code className="truncate text-xs text-muted-foreground">{hash}</code>
                <button
                  className="text-xs font-semibold text-danger disabled:opacity-50"
                  disabled={!canManage}
                  onClick={() =>
                    onDeviceChange({
                      ...deviceControls,
                      approvedUsbDeviceHashes: deviceControls.approvedUsbDeviceHashes.filter((item) => item !== hash),
                    })
                  }
                  type="button"
                >
                  Remove
                </button>
              </div>
            ))
          ) : (
            <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
              No USB device hashes are approved yet.
            </p>
          )}
        </div>
        <div className="mt-3 grid gap-2">
          <PolicyToggleRow
            disabled={!canManage}
            enabled={deviceControls.observeUnknownUsbStorage}
            label="Observe unknown storage"
            detail="Unknown removable storage remains visible and unapproved"
            onClick={() => toggleDevice("observeUnknownUsbStorage")}
          />
          <PolicyToggleRow
            disabled={!canManage}
            enabled={deviceControls.allowRemovableReadOnly}
            label="Allow removable read-only control"
            detail="Permit governed read-only containment"
            onClick={() => toggleDevice("allowRemovableReadOnly")}
            tone="danger"
          />
          <PolicyToggleRow
            disabled={!canManage}
            enabled={deviceControls.allowPerDeviceUsbControl}
            label="Allow per-device USB control"
            detail="Typed disable/enable by Agent device hash"
            onClick={() => toggleDevice("allowPerDeviceUsbControl")}
            tone="danger"
          />
          <PolicyToggleRow
            disabled={!canManage}
            enabled={deviceControls.blockUnknownUsbStorage}
            label="Block unknown USB storage"
            detail="Opt-in prevention gate; off by default and locally bounded"
            onClick={() => toggleDevice("blockUnknownUsbStorage")}
            tone="danger"
          />
        </div>
      </div>

      <div className="bg-card/90 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-2 rounded-xl border border-border/65 bg-background/25 p-3 text-xs">
            <span className="font-medium">Risk profile</span>
            <Select
              disabled={!canManage}
              value={risk.ruleProfile}
              onChange={(event) =>
                onRiskChange({ ...risk, ruleProfile: event.target.value as RiskControls["ruleProfile"] })
              }
            >
              <option value="conservative">Conservative</option>
              <option value="balanced">Balanced</option>
              <option value="sensitive">Sensitive</option>
            </Select>
          </label>
          <label className="grid gap-2 rounded-xl border border-border/65 bg-background/25 p-3 text-xs">
            <span className="font-medium">Minimum alert score · {risk.minimumAlertScore}/100</span>
            <input
              disabled={!canManage}
              max="100"
              min="0"
              onChange={(event) => onRiskChange({ ...risk, minimumAlertScore: Number(event.target.value) })}
              type="range"
              value={risk.minimumAlertScore}
            />
            <small className="text-xs text-muted-foreground">Raise the floor to suppress low-value findings.</small>
          </label>
        </div>
        <div className="mt-3">
          <PolicyToggleRow
            disabled={!canManage}
            enabled={risk.allowBlockMode}
            label="Allow detection Block mode"
            detail="Explicit upper gate. Local/central safety and approval rules still apply."
            onClick={() => onRiskChange({ ...risk, allowBlockMode: !risk.allowBlockMode })}
            tone="danger"
          />
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {ruleCatalog.map(([id, label]) => {
            const enabled = risk.ruleOverrides[id] ?? true;
            const mode = risk.ruleModes[id] ?? (enabled ? "audit" : "disabled");
            return (
              <div
                className="grid gap-2 rounded-xl border border-border/65 bg-background/30 px-3 py-2 text-xs"
                key={id}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <strong className="block truncate text-xs">{label}</strong>
                    <small className="text-xs text-muted-foreground">{id}</small>
                  </span>
                  <StatusLabel
                    tone={mode === "block" ? "danger" : mode === "warn" ? "warning" : enabled ? "success" : "neutral"}
                  >
                    {mode}
                  </StatusLabel>
                </div>
                <Select
                  className="h-9 text-xs"
                  disabled={!canManage}
                  onChange={(event) => setRuleMode(id, event.target.value as RiskControls["ruleModes"][string])}
                  value={mode}
                >
                  <option value="disabled">Disabled</option>
                  <option value="audit">Audit</option>
                  <option value="warn">Warn</option>
                  <option disabled={!risk.allowBlockMode} value="block">
                    Block
                  </option>
                </Select>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
