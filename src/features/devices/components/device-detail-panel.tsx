"use client";

import {
  Activity,
  AlertTriangle,
  HardDrive,
  KeyRound,
  LockKeyhole,
  Network,
  Radio,
  RotateCcw,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import { BrandedState, ObservationDivider, ObservationMark, RiskTrend } from "@/components/experience/insideer-eye-system";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeviceStatusBadge, PatchStatusBadge } from "@/features/devices/components/device-ui";
import { cn } from "@/lib/utils";
import type { DeviceAction, DeviceInventoryItem } from "@/types/device";

type DeviceTab = "overview" | "posture" | "relationships" | "actions";

function riskTone(score: number): "critical" | "warning" | "info" | "success" {
  if (score >= 80) return "critical";
  if (score >= 60) return "warning";
  if (score >= 35) return "info";
  return "success";
}

export function DeviceDetailPanel({
  device,
  canManage,
  canIsolate,
  onClose,
  onAction,
  className,
  embedded = false,
}: {
  device: DeviceInventoryItem;
  canManage: boolean;
  canIsolate: boolean;
  onClose: () => void;
  onAction: (action: DeviceAction) => void;
  className?: string;
  embedded?: boolean;
}) {
  const [tab, setTab] = useState<DeviceTab>("overview");
  return (
    <aside className={cn("identity-detail-panel device-detail-panel ie-device-inspector", embedded && "identity-detail-panel-embedded", className)} aria-label={`${device.hostname} details`}>
      {!embedded ? (
        <header className="identity-detail-header ie-device-inspector-header">
          <div className="flex min-w-0 items-center gap-3">
            <ObservationMark compact tone={riskTone(device.riskScore)} />
            <div className="min-w-0">
              <div className="flex items-center gap-2"><h2>{device.hostname}</h2><span className={cn("ie-status-shape", device.status === "online" ? "is-success" : device.status === "isolated" ? "is-critical" : "is-warning")} aria-hidden="true" /></div>
              <p>{device.displayName}</p>
              <small>{device.os} {device.osVersion} · {device.user}</small>
            </div>
          </div>
          <Button aria-label="Close device details" onClick={onClose} size="icon-sm" variant="ghost"><X /></Button>
        </header>
      ) : null}

      <nav className="identity-detail-tabs ie-device-tabs" aria-label="Device detail sections">
        {(["overview", "posture", "relationships", "actions"] as const).map((value) => (
          <button className={cn("identity-detail-tab capitalize", tab === value && "identity-detail-tab-active")} key={value} onClick={() => setTab(value)} type="button">{value}</button>
        ))}
      </nav>

      <div className="identity-detail-body ie-device-body scrollbar-thin">
        {tab === "overview" ? <Overview device={device} /> : null}
        {tab === "posture" ? <Posture device={device} /> : null}
        {tab === "relationships" ? <Relationships device={device} /> : null}
        {tab === "actions" ? <Actions canIsolate={canIsolate} canManage={canManage} device={device} onAction={onAction} /> : null}
      </div>
    </aside>
  );
}

function Overview({ device }: { device: DeviceInventoryItem }) {
  const progression = useMemo(() => {
    const exposure = Math.min(100, Math.max(0, device.riskScore));
    const posture = Math.min(100, Math.max(0, 100 - device.healthScore));
    const vulnerability = Math.min(100, device.vulnerabilities * 8 + device.criticalVulnerabilities * 16);
    return [posture, vulnerability, exposure];
  }, [device]);

  return (
    <div className="space-y-3">
      <section className="ie-device-risk-progression">
        <ObservationDivider label="Device risk progression" trailing={<StatusLabel tone={device.riskLevel === "critical" ? "danger" : device.riskLevel === "high" ? "warning" : "info"}>{device.riskLevel}</StatusLabel>} />
        <RiskTrend current={device.riskScore} detail="Posture → vulnerability exposure → current risk snapshot" label="Current exposure" tone={riskTone(device.riskScore)} values={progression} />
        <p>This is a snapshot progression built from returned posture and vulnerability dimensions, not a historical time series.</p>
      </section>

      <section className="ie-device-current-state">
        <ObservationDivider label="Current state" />
        <div className="ie-state-row"><DeviceStatusBadge status={device.status} /><PatchStatusBadge status={device.patchStatus} /><StatusLabel tone={device.encryption === "encrypted" ? "success" : device.encryption === "unknown" ? "neutral" : "warning"}><KeyRound /> {device.encryption}</StatusLabel></div>
        <dl>
          <DataRow label="Assigned user" value={device.user} />
          <DataRow label="Platform" value={`${device.os} · ${device.osVersion}`} />
          <DataRow label="IP address" value={device.ipAddress} mono />
          <DataRow label="Policy" value={device.policy} />
          <DataRow label="Last observed" value={device.lastSeen} />
        </dl>
      </section>

      <section className="ie-device-exposure-grid">
        <ObservationDivider label="Exposure facts" />
        <div>
          <Metric icon={AlertTriangle} label="Vulnerabilities" value={device.vulnerabilities} tone={device.criticalVulnerabilities ? "critical" : "warning"} />
          <Metric icon={ShieldCheck} label="Critical vulnerabilities" value={device.criticalVulnerabilities} tone={device.criticalVulnerabilities ? "critical" : "success"} />
          <Metric icon={Activity} label="Linked incidents" value={device.incidents} tone={device.incidents ? "warning" : "success"} />
          <Metric icon={Radio} label="Agent state" value={device.agentStatus} tone={device.agentStatus === "connected" ? "success" : "warning"} />
        </div>
      </section>
    </div>
  );
}

function Posture({ device }: { device: DeviceInventoryItem }) {
  const rows = [
    { icon: Radio, label: "Agent", state: device.agentStatus, detail: "Provider-reported connectivity", tone: device.agentStatus === "connected" ? "success" as const : "warning" as const },
    { icon: ShieldCheck, label: "Patch baseline", state: device.patchStatus, detail: `${device.criticalVulnerabilities} critical vulnerabilities`, tone: device.patchStatus === "current" ? "success" as const : device.patchStatus === "critical" ? "critical" as const : "warning" as const },
    { icon: KeyRound, label: "Encryption", state: device.encryption, detail: "Inventory encryption state", tone: device.encryption === "encrypted" ? "success" as const : "warning" as const },
    { icon: Network, label: "Network state", state: device.status, detail: device.ipAddress, tone: device.status === "online" ? "success" as const : device.status === "isolated" ? "critical" as const : "warning" as const },
  ];
  return (
    <section className="ie-posture-matrix">
      <ObservationDivider label="Deployment and patch posture" trailing={<span>Health {device.healthScore}/100</span>} />
      {rows.map(({ icon: Icon, ...row }) => (
        <article className={cn(`is-${row.tone}`)} key={row.label}>
          <span><Icon /></span><div><strong>{row.label}</strong><p>{row.detail}</p></div><small>{row.state.replaceAll("-", " ")}</small>
        </article>
      ))}
      <BrandedState description="The inventory provider did not return installed software, detailed policy evidence, or a historical posture timeline in this list response." impact="Software versions and historical events are intentionally not inferred." kind="empty" nextStep="Open the full device record when a detail provider is connected." title="Deep posture data not returned" />
    </section>
  );
}

function Relationships({ device }: { device: DeviceInventoryItem }) {
  const relationships = [
    { icon: UserRound, label: device.user, detail: device.userEmail, type: "Assigned user" },
    { icon: ShieldCheck, label: device.policy, detail: device.patchStatus, type: "Policy" },
    { icon: Radio, label: `Agent ${device.agentStatus}`, detail: device.lastSeen, type: "Agent relationship" },
    { icon: Activity, label: `${device.incidents} linked incident${device.incidents === 1 ? "" : "s"}`, detail: `${device.vulnerabilities} vulnerabilities`, type: "Security context" },
  ];
  return (
    <section className="ie-device-relationships">
      <ObservationDivider label="Device relationships" />
      <div className="ie-relationship-origin"><ObservationMark compact tone={riskTone(device.riskScore)} /><div><strong>{device.hostname}</strong><p>{device.os} · {device.ipAddress}</p></div></div>
      <div>
        {relationships.map(({ icon: Icon, label, detail, type }) => <article key={type}><span><Icon /></span><div><small>{type}</small><strong>{label}</strong><p>{detail}</p></div></article>)}
      </div>
    </section>
  );
}

function Actions({ device, canManage, canIsolate, onAction }: { device: DeviceInventoryItem; canManage: boolean; canIsolate: boolean; onAction: (action: DeviceAction) => void }) {
  return (
    <div className="space-y-3">
      <section className="ie-action-preview">
        <ObservationDivider label="Governed remote actions" />
        <p>Each action creates a typed request and remains behind approval, queue, agent acknowledgement, execution, and verification boundaries.</p>
        <dl><DataRow label="Target" value={device.hostname} /><DataRow label="Provider path" value={`Agent ${device.agentStatus}`} /><DataRow label="Current state" value={device.status} /></dl>
      </section>
      <div className="ie-guided-actions is-stacked">
        <Button disabled={!canManage} onClick={() => onAction("scan")} variant="outline"><ShieldCheck /> Connection test</Button>
        <Button disabled={!canManage} onClick={() => onAction("collect-logs")} variant="outline"><Activity /> Collect snapshot</Button>
        <Button disabled={!canManage} onClick={() => onAction("flush-queue")} variant="outline"><Activity /> Flush queue</Button>
        <Button disabled={!canManage} onClick={() => onAction("request-update")} variant="outline"><RotateCcw /> Refresh policy</Button>
        <Button disabled={!canManage} onClick={() => onAction("restart-agent")} variant="outline"><RotateCcw /> Restart agent</Button>
        {device.status === "isolated" ? <Button disabled title="Release requires the provider that performed isolation." variant="outline"><Network /> Release unavailable</Button> : <Button disabled title="Isolation requires a connected EDR/MDM enforcement provider." variant="danger"><LockKeyhole /> Isolation unavailable</Button>}
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value, tone }: { icon: typeof HardDrive; label: string; value: string | number; tone: "critical" | "warning" | "info" | "success" }) {
  return <article className={cn(`is-${tone}`)}><span><Icon /></span><strong>{value}</strong><p>{label}</p></article>;
}

function DataRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div><dt>{label}</dt><dd className={cn("capitalize", mono && "font-mono")}>{value}</dd></div>;
}
