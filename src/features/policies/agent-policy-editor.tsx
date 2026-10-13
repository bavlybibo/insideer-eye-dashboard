"use client";
import {
  Activity,
  ClipboardCheck,
  Eye,
  Gauge,
  Database,
  Monitor,
  Network,
  RefreshCw,
  Save,
  ShieldCheck,
  ShieldOff,
  Usb,
} from "lucide-react";
import { useMemo, useState } from "react";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AgentPolicyDeviceRiskControls } from "@/features/policies/agent-policy-device-risk-controls";
import { AgentPolicyResponseControls } from "@/features/policies/agent-policy-response-controls";
import { AgentPolicy0191Controls } from "@/features/policies/agent-policy-0191-controls";
import { PolicyToggleRow } from "@/features/policies/policy-toggle-row";
import type { AgentPolicyDocument } from "@/types/agent-control-plane";


type EditableState = Pick<
  AgentPolicyDocument,
  "risk" | "capabilities" | "privacy" | "performance" | "deviceControls" | "dashboardControls" | "aiGovernance" | "sensitiveDataGuard" | "endpointOperations"
>;

type BooleanRecordKey<T> = {
  [K in keyof T]: T[K] extends boolean ? K : never;
}[keyof T];

export function AgentPolicyEditor({
  policyId,
  document,
  canManage,
}: {
  policyId: string;
  document: AgentPolicyDocument;
  canManage: boolean;
}) {
  const [state, setState] = useState<EditableState>({
    risk: { ...document.risk, ruleOverrides: { ...document.risk.ruleOverrides }, ruleModes: { ...document.risk.ruleModes } },
    capabilities: { ...document.capabilities },
    performance: { ...document.performance },
    privacy: { ...document.privacy },
    deviceControls: {
      ...document.deviceControls,
      approvedUsbDeviceHashes: [...document.deviceControls.approvedUsbDeviceHashes],
    },
    dashboardControls: { ...document.dashboardControls },
    aiGovernance: { ...document.aiGovernance, appPolicies: { ...document.aiGovernance.appPolicies } },
    sensitiveDataGuard: { ...document.sensitiveDataGuard, classificationActions: { ...document.sensitiveDataGuard.classificationActions }, activityActions: { ...document.sensitiveDataGuard.activityActions } },
    endpointOperations: { ...document.endpointOperations, requiredSoftwareIds: [...document.endpointOperations.requiredSoftwareIds], prohibitedSoftwareIds: [...document.endpointOperations.prohibitedSoftwareIds], selfHealingRules: { ...document.endpointOperations.selfHealingRules } },
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(
    canManage
      ? "The managed endpoint Agent applies adaptive performance, endpoint operations, privacy-safe governance and governed response after policy acknowledgement."
      : "You can inspect this policy, but your role cannot author it.",
  );

  const sensorCoverage = useMemo(() => {
    const values = [
      state.capabilities.health,
      state.capabilities.processActivity,
      state.capabilities.dataMovement,
      state.capabilities.networkAttribution,
      state.capabilities.registryActivity,
      state.capabilities.usbPortMonitoring,
      state.capabilities.foregroundActivity,
      state.capabilities.clipboardActivity,
      state.capabilities.removableTransferCorrelation,
      state.capabilities.sessionPresence,
    ];
    return `${values.filter(Boolean).length}/${values.length}`;
  }, [state.capabilities]);

  function toggleCapability(key: BooleanRecordKey<AgentPolicyDocument["capabilities"]>) {
    setState((value) => ({
      ...value,
      capabilities: { ...value.capabilities, [key]: !value.capabilities[key] },
    }));
  }

  async function save() {
    if (!canManage) return;
    setSaving(true);
    setMessage("Saving policy and queuing refresh-policy on assigned Agents…");
    try {
      const response = await fetch(`/api/policies/${encodeURIComponent(policyId)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(state),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Policy update failed.");
      setMessage(`Policy v${payload?.data?.version ?? "new"} saved. Assigned Agents will hot-apply it after acknowledgement.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Policy update failed.");
    } finally {
      setSaving(false);
    }
  }

  const sensors = [
    ["health", "Health & integrity", "Heartbeat, resource budget and queue integrity", Gauge],
    ["processActivity", "Process activity", "Lifecycle + PID + binary trust metadata", Activity],
    ["dataMovement", "File movement", "Metadata-only file lifecycle in approved locations", ShieldCheck],
    ["networkAttribution", "Network attribution", "TCP/UDP endpoints and process attribution", Network],
    ["registryActivity", "Registry persistence", "Persistence-sensitive Run, RunOnce and Services metadata via native ETW", Database],
    ["usbPortMonitoring", "USB port inventory", "Connect/remove metadata across physical USB ports", Usb],
    ["foregroundActivity", "Foreground application", "Active process name only; no window title or URL", Eye],
    ["clipboardActivity", "Clipboard activity", "Change/source/format metadata; never clipboard contents", ClipboardCheck],
    ["removableTransferCorrelation", "Removable transfer correlation", "Hash/size/direction metadata for files crossing removable volumes", Usb],
    ["sessionPresence", "Windows session presence", "Console/RDP connection and lock state from SCM/WTS without content collection", Monitor],
  ] as const;

  return (
    <section className="overflow-hidden rounded-2xl border border-primary/22 bg-[radial-gradient(circle_at_100%_0%,color-mix(in_srgb,var(--primary)_9%,transparent),transparent_26rem),color-mix(in_srgb,var(--card)_96%,transparent)]">
      <div className="border-b border-border/65 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <h3 className="font-semibold">Endpoint runtime policy</h3>
            </div>
            <p className="mt-1 max-w-4xl text-xs leading-5 text-muted-foreground">
              One acknowledged policy now controls live sensor execution, privacy-safe session context,
              removable-device trust and typed response actions. Content capture stays hard-disabled.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusLabel tone="info">Sensors {sensorCoverage}</StatusLabel>
            <StatusLabel tone={canManage ? "success" : "warning"}>{canManage ? "Authoring enabled" : "Read only"}</StatusLabel>
          </div>
        </div>
      </div>

      <div className="grid gap-px bg-border/45 xl:grid-cols-[1.05fr_1fr]">
        <div className="bg-card/90 p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">Live sensor plane</p>
              <p className="mt-1 text-xs text-muted-foreground">Hot-gated after the Agent acknowledges the policy.</p>
            </div>
            <StatusLabel tone="success">Metadata only</StatusLabel>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {sensors.map(([key, label, detail, Icon]) => (
              <button
                className={cn(
                  "rounded-xl border p-3 text-left transition disabled:opacity-70",
                  state.capabilities[key] ? "border-primary/25 bg-primary/[0.035]" : "border-border/65 bg-background/30",
                )}
                disabled={!canManage || key === "health"}
                key={key}
                onClick={() => toggleCapability(key)}
                type="button"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-8 place-items-center rounded-lg border border-border/55 bg-background/50"><Icon className="size-4 text-primary" /></span>
                  <StatusLabel tone={state.capabilities[key] ? "success" : "neutral"}>{state.capabilities[key] ? "On" : "Off"}</StatusLabel>
                </div>
                <strong className="mt-3 block text-xs">{label}</strong>
                <small className="mt-1 block text-xs leading-4 text-muted-foreground">{detail}</small>
              </button>
            ))}
          </div>

          <div className="mt-5 rounded-xl border border-border/65 bg-background/25 p-4">
            <div className="flex items-start gap-3">
              <ShieldOff className="mt-0.5 size-4 shrink-0 text-success" />
              <div>
                <strong className="text-xs">Hard privacy boundary</strong>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  No keystrokes, screenshots, clipboard content, raw file content, message content, browser URL or window/document title is collected.
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <PolicyToggleRow
                disabled={!canManage}
                enabled={state.privacy.collectForegroundApplicationName}
                label="Foreground process name"
                detail="Process name + PID/session only"
                onClick={() => setState((value) => ({ ...value, privacy: { ...value.privacy, collectForegroundApplicationName: !value.privacy.collectForegroundApplicationName } }))}
              />
              <PolicyToggleRow
                disabled={!canManage}
                enabled={state.privacy.collectClipboardMetadata}
                label="Clipboard metadata"
                detail="Change count, source process and format category only"
                onClick={() => setState((value) => ({ ...value, privacy: { ...value.privacy, collectClipboardMetadata: !value.privacy.collectClipboardMetadata } }))}
              />
            </div>
          </div>
        </div>

        <AgentPolicyResponseControls
          canManage={canManage}
          controls={state.dashboardControls}
          onChange={(dashboardControls) => setState((value) => ({ ...value, dashboardControls }))}
        />
      </div>

      <AgentPolicy0191Controls
        canManage={canManage}
        value={{ performance: state.performance, aiGovernance: state.aiGovernance, sensitiveDataGuard: state.sensitiveDataGuard, endpointOperations: state.endpointOperations }}
        onChange={(next) => setState((current) => ({ ...current, ...next }))}
      />

      <AgentPolicyDeviceRiskControls
        canManage={canManage}
        deviceControls={state.deviceControls}
        risk={state.risk}
        onDeviceChange={(deviceControls) => setState((value) => ({ ...value, deviceControls }))}
        onRiskChange={(risk) => setState((value) => ({ ...value, risk }))}
      />

      <div className="flex flex-wrap items-center gap-3 border-t border-border/65 bg-card/90 p-4">
        <Button disabled={!canManage || saving} onClick={save}><Save />{saving ? "Saving…" : "Save & rollout"}</Button>
        <Button disabled={saving} onClick={() => window.location.reload()} variant="outline"><RefreshCw />Refresh state</Button>
        <p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">{message}</p>
      </div>
    </section>
  );
}
