"use client";

import { Activity, Gauge, HeartPulse, ShieldCheck, Wrench } from "lucide-react";
import { useState } from "react";

import { PageSurface } from "@/components/experience/surfaces";
import { TextMetadata, TextSecondary } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Agent0191OperationalSnapshot, AgentCapabilityId, EndpointOperationsAction, ManagedAgentRecord } from "@/types/agent-control-plane";

function stateTone(value?: string): "success" | "warning" | "danger" | "info" | "neutral" {
  const normalized = (value ?? "").toLowerCase();
  if (["healthy", "active", "normal", "verified", "authorized", "ready", "current"].some((word) => normalized.includes(word))) return "success";
  if (["failed", "error", "critical", "blocked"].some((word) => normalized.includes(word))) return "danger";
  if (["degraded", "pending", "warning", "conserve", "drift", "required"].some((word) => normalized.includes(word))) return "warning";
  return value ? "info" : "neutral";
}

type ActionKind = EndpointOperationsAction["kind"];
const actionOptions: Record<ActionKind, readonly string[]> = {
  patch_scan: ["scan"], patch_install: ["install", "install_security"], software_install: ["install"], software_update: ["update"], software_uninstall: ["uninstall"],
  self_heal: ["flush_dns", "restart_spooler", "restart_windows_audio", "restart_explorer", "refresh_policy"],
};
const actionCapability: Record<ActionKind, AgentCapabilityId> = {
  patch_scan: "patch_provider_contract_v1", patch_install: "patch_provider_contract_v1", software_install: "software_provider_contract_v1", software_update: "software_provider_contract_v1", software_uninstall: "software_provider_contract_v1", self_heal: "typed_self_healing_v1",
};
const capabilityBadges: AgentCapabilityId[] = ["adaptive_sensor_control_v1","fleet_performance_reporting_v1","device_health_v1","app_health_resource_v1","endpoint_operations_v1","typed_self_healing_v1","patch_provider_contract_v1","software_provider_contract_v1","policy_triggered_evidence_snapshots"];

export function Agent0191OperationsTab({ agent, snapshot, canApproveTechnician, canManageEndpoint }: { agent: ManagedAgentRecord; snapshot: Agent0191OperationalSnapshot; canApproveTechnician: boolean; canManageEndpoint: boolean }) {
  const [technician, setTechnician] = useState(snapshot.technicianAccess);
  const [actionKind, setActionKind] = useState<ActionKind>("self_heal");
  const [actionName, setActionName] = useState("flush_dns");
  const [actionTarget, setActionTarget] = useState("dns_resolution_failure");
  const [actionReason, setActionReason] = useState("Bounded endpoint maintenance requested from the Agent operations workspace.");
  const [actionMessage, setActionMessage] = useState("");
  const [message, setMessage] = useState("");
  const [challengeCode, setChallengeCode] = useState("");
  const performance = snapshot.fleetPerformance;
  const operations = snapshot.endpointOperations;
  const heartbeatCapabilities = new Set(agent.capabilities);

  function changeActionKind(kind: ActionKind) { setActionKind(kind); setActionName(actionOptions[kind][0]); setActionTarget(kind === "self_heal" ? "endpoint_health_issue" : ""); }

  async function queueEndpointAction() {
    setActionMessage("Queueing typed endpoint action…");
    const response = await fetch(`/api/agents/${encodeURIComponent(agent.id)}/endpoint-operations/actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: actionKind, action: actionName, target: actionTarget.trim(), reason: actionReason.trim() }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) { setActionMessage(payload?.error?.message ?? "Endpoint action failed."); return; }
    setActionMessage(`${actionKind.replaceAll("_", " ")} queued as ${payload?.data?.actionId ?? "typed action"}. Patch/software execution still requires provider truth.`);
  }

  async function approveRequested() {
    if (!technician?.challengeId || !technician.requestedCapabilities.length || !/^\d{6}$/.test(challengeCode)) return;
    setMessage("Authorizing a bounded technician session…");
    const response = await fetch(`/api/agents/${encodeURIComponent(agent.id)}/technician-access`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challengeId: technician.challengeId, challengeCode, capabilities: technician.requestedCapabilities, durationMinutes: 15, reason: technician.reason ?? "Approved local technician troubleshooting session." }),
    });
    const payload = await response.json();
    if (!response.ok) { setMessage(payload?.error?.message ?? "Technician access approval failed."); return; }
    setTechnician(payload.data);
    setChallengeCode("");
    setMessage("Technician access authorized for 15 minutes. The grant remains device-scoped and capability-scoped.");
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 xl:grid-cols-4">
        <PageSurface className="p-4"><div className="flex items-center gap-2"><Gauge className="size-4 text-primary" /><strong className="text-sm">Adaptive performance</strong></div><div className="mt-3 flex items-center gap-2"><StatusLabel tone={stateTone(performance?.adaptiveMode)}>{performance?.adaptiveMode ?? "Not reported"}</StatusLabel><TextMetadata>{performance ? `${performance.cpuPercent}% CPU · ${performance.queueUtilizationPercent}% queue` : "fleet-performance-v1 pending"}</TextMetadata></div></PageSurface>
        <PageSurface className="p-4"><div className="flex items-center gap-2"><HeartPulse className="size-4 text-primary" /><strong className="text-sm">Device health</strong></div><div className="mt-3 flex items-center gap-2"><StatusLabel tone={stateTone(operations?.deviceHealth.state)}>{operations?.deviceHealth.state ?? "Not reported"}</StatusLabel><TextMetadata>{operations ? `${operations.deviceHealth.score}/100` : "endpoint-operations-v1 pending"}</TextMetadata></div></PageSurface>
        <PageSurface className="p-4"><div className="flex items-center gap-2"><Wrench className="size-4 text-primary" /><strong className="text-sm">Patch / software</strong></div><div className="mt-3 flex flex-wrap gap-2"><StatusLabel tone={stateTone(String(operations?.patchManagement.state ?? ""))}>{String(operations?.patchManagement.state ?? "Not reported")}</StatusLabel><StatusLabel tone={stateTone(String(operations?.softwareManagement.state ?? ""))}>{String(operations?.softwareManagement.state ?? "Software pending")}</StatusLabel></div></PageSurface>
        <PageSurface className="p-4"><div className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /><strong className="text-sm">Self-healing</strong></div><div className="mt-3 flex items-center gap-2"><StatusLabel tone={stateTone(String(operations?.selfHealing.state ?? ""))}>{String(operations?.selfHealing.state ?? "Not reported")}</StatusLabel><TextMetadata>{operations?.selfHealing.successes24h !== undefined ? `${operations.selfHealing.successes24h} successful / 24h` : "Typed only"}</TextMetadata></div></PageSurface>
      </div>

      <PageSurface className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><h3 className="text-sm font-semibold">Agent capability truth</h3><TextSecondary>Capabilities come from the Agent enrollment contract. Version numbers never grant control implicitly.</TextSecondary></div>
          <StatusLabel tone={heartbeatCapabilities.has("endpoint_operations_v1") ? "success" : "warning"}>{heartbeatCapabilities.has("endpoint_operations_v1") ? "Endpoint Operations advertised" : "Endpoint Operations unavailable"}</StatusLabel>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {capabilityBadges.map((capability) => <StatusLabel key={capability} tone={heartbeatCapabilities.has(capability) ? "success" : "neutral"}>{capability}</StatusLabel>)}
        </div>
      </PageSurface>

      <PageSurface className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><h3 className="text-sm font-semibold">Typed Endpoint Operations</h3><TextSecondary>The managed Agent accepts only the exact patch/software/self-healing contract. Patch and software actions remain provider-required until a trusted provider attests execution.</TextSecondary></div><StatusLabel tone={canManageEndpoint && heartbeatCapabilities.has("endpoint_operations_v1") ? "success" : "neutral"}>{canManageEndpoint ? "Governed actions" : "Read only"}</StatusLabel></div>
        <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_1.4fr]">
          <label className="text-xs text-muted-foreground">Kind<select className="mt-1 w-full rounded-md border border-border bg-background px-2 py-2 text-xs text-foreground" disabled={!canManageEndpoint} onChange={(event) => changeActionKind(event.target.value as ActionKind)} value={actionKind}>{(Object.keys(actionOptions) as ActionKind[]).filter((kind) => heartbeatCapabilities.has(actionCapability[kind]) && heartbeatCapabilities.has("endpoint_operations_v1")).map((kind) => <option key={kind} value={kind}>{kind.replaceAll("_", " ")}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Action<select className="mt-1 w-full rounded-md border border-border bg-background px-2 py-2 text-xs text-foreground" disabled={!canManageEndpoint} onChange={(event) => setActionName(event.target.value)} value={actionName}>{actionOptions[actionKind].map((action) => <option key={action} value={action}>{action.replaceAll("_", " ")}</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Target<input className="mt-1 w-full rounded-md border border-border bg-background px-2 py-2 text-xs text-foreground" disabled={!canManageEndpoint} maxLength={500} onChange={(event) => setActionTarget(event.target.value)} placeholder="CVE/package/health issue identifier" value={actionTarget} /></label>
        </div>
        <div className="mt-3 flex flex-col gap-3 md:flex-row"><input className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground" disabled={!canManageEndpoint} maxLength={1000} onChange={(event) => setActionReason(event.target.value)} value={actionReason} /><Button disabled={!canManageEndpoint || !heartbeatCapabilities.has("endpoint_operations_v1") || actionReason.trim().length < 10 || (actionKind !== "patch_scan" && !actionTarget.trim())} onClick={queueEndpointAction} variant="outline"><Wrench />Queue typed action</Button></div>
        {actionMessage ? <p className="mt-3 text-xs text-muted-foreground">{actionMessage}</p> : null}
      </PageSurface>

      <div className="grid gap-5 xl:grid-cols-[1fr_.8fr]">
        <PageSurface className="p-5">
          <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Policy-triggered evidence</h3><TextSecondary>High/Critical bounded JPEG evidence only. This surface is not continuous screen recording.</TextSecondary></div><StatusLabel tone={snapshot.evidenceSnapshots.length ? "info" : "neutral"}>{snapshot.evidenceSnapshots.length} recent</StatusLabel></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {snapshot.evidenceSnapshots.length ? snapshot.evidenceSnapshots.slice(0, 6).map((item) => (
              <a className="overflow-hidden rounded-xl border border-border/65 bg-background/35" href={`/api/evidence/snapshots/${encodeURIComponent(item.evidenceId)}/image`} key={item.evidenceId} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}<img alt={`Evidence ${item.evidenceId}`} className="aspect-video w-full object-cover" src={`/api/evidence/snapshots/${encodeURIComponent(item.evidenceId)}/image`} />
                <div className="p-3"><div className="flex items-center gap-2"><StatusLabel tone={item.triggerSeverity === "critical" ? "danger" : "warning"}>{item.triggerSeverity}</StatusLabel><TextMetadata>Risk {item.riskScore}</TextMetadata></div><p className="mt-2 truncate text-xs font-medium">{item.ruleId}</p><TextMetadata>{new Date(item.capturedAt).toLocaleString()}</TextMetadata></div>
              </a>
            )) : <TextSecondary>No bounded evidence snapshot has been ingested for this Agent.</TextSecondary>}
          </div>
        </PageSurface>

        <PageSurface className="p-5">
          <div className="flex items-center gap-2"><Activity className="size-4 text-primary" /><h3 className="text-sm font-semibold">Local Technician Mode</h3></div>
          <TextSecondary className="mt-1">Organization-authorized JIT troubleshooting on this device. Access is short-lived, capability-scoped and auditable.</TextSecondary>
          <div className="mt-4 rounded-xl border border-border/65 bg-background/30 p-4">
            <div className="flex flex-wrap items-center gap-2"><StatusLabel tone={stateTone(technician?.state)}>{technician?.state ?? "locked"}</StatusLabel>{technician?.expiresAt ? <TextMetadata>Expires {new Date(technician.expiresAt).toLocaleTimeString()}</TextMetadata> : null}</div>
            {technician?.requestedCapabilities.length ? <div className="mt-3 flex flex-wrap gap-1.5">{technician.requestedCapabilities.map((cap) => <StatusLabel key={cap} tone={technician.capabilities.includes(cap) ? "success" : "neutral"}>{cap}</StatusLabel>)}</div> : null}
            {technician?.state === "challenge_pending" && canApproveTechnician ? (
              <div className="mt-4 grid gap-2">
                <label className="text-xs text-muted-foreground">
                  6-digit code shown on the employee endpoint
                  <input
                    autoComplete="one-time-code"
                    className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-sm tracking-[0.25em] text-foreground"
                    inputMode="numeric"
                    maxLength={6}
                    onChange={(event) => setChallengeCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    value={challengeCode}
                  />
                </label>
                <Button disabled={!/^\d{6}$/.test(challengeCode)} onClick={approveRequested}>Verify code + approve · 15m</Button>
              </div>
            ) : null}
            {message ? <p className="mt-3 text-xs text-muted-foreground">{message}</p> : null}
          </div>
        </PageSurface>
      </div>
    </div>
  );
}
