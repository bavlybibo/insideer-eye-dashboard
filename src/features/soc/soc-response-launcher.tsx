"use client";

import { useMemo, useState } from "react";
import { PlayCircle, ShieldCheck } from "lucide-react";

import { API_CONTRACTS } from "@/config/api-contracts";
import { Button } from "@/components/ui/button";
import { StatusLabel } from "@/components/ui/badge";
import { apiRequest } from "@/services/http-client";
import { agentCommandTypes, type AgentCommandType } from "@/types/agent-control-plane";
import type { FleetResponseCampaign, SocFleetRow } from "@/types/soc";

const safeDirect = new Set<AgentCommandType>([
  "collect_snapshot",
  "refresh_policy",
  "flush_event_queue",
  "run_connection_test",
  "collect_forensic_package",
]);
const fleetCommandTypes = agentCommandTypes.filter((commandType) => commandType !== "terminate_process");

export function SocResponseLauncher({
  agents,
  campaigns,
  canManage,
}: {
  agents: SocFleetRow[];
  campaigns: FleetResponseCampaign[];
  canManage: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [commandType, setCommandType] = useState<AgentCommandType>("collect_snapshot");
  const [reason, setReason] = useState("SOC fleet verification and evidence collection.");
  const [dryRun, setDryRun] = useState(true);
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const commandIsSafeDirect = safeDirect.has(commandType);
  const effectiveDryRun = commandIsSafeDirect ? dryRun : true;
  const healthyAgents = useMemo(() => agents.filter((agent) => agent.status !== "offline"), [agents]);

  function toggle(agentId: string) {
    setSelected((current) => current.includes(agentId) ? current.filter((value) => value !== agentId) : [...current, agentId]);
  }

  async function submit() {
    if (!canManage || !selected.length) return;
    setSubmitting(true);
    setNotice(effectiveDryRun ? "Recording blast-radius preview…" : "Creating governed per-endpoint commands…");
    try {
      await apiRequest(API_CONTRACTS.soc.responseCampaigns, {
        method: "POST",
        body: JSON.stringify({
          name: `${commandType.replaceAll("_", " ")} · ${selected.length} endpoints`,
          commandType,
          reason,
          agentIds: selected,
          parameters: {},
          dryRun: effectiveDryRun,
          expiresInMinutes: 30,
        }),
      }, { idempotencyKey: crypto.randomUUID() });
      setNotice(effectiveDryRun
        ? "Dry-run recorded. No endpoint command executed."
        : "Campaign created. Endpoint policy and approval gates remain authoritative.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Fleet response campaign failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border/70 bg-card/58 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Fleet response</p><h2 className="mt-1 text-sm font-semibold">Governed multi-endpoint action</h2></div>
        <StatusLabel tone={canManage ? "success" : "warning"}>{canManage ? "Authorized" : "Read only"}</StatusLabel>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">Select up to 50 Agents. High-impact actions are preview-only here; existing endpoint policy, role and approval checks remain unchanged.</p>

      <label className="mt-4 block text-xs font-medium">Command</label>
      <select className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs" value={commandType} onChange={(event) => setCommandType(event.target.value as AgentCommandType)} disabled={!canManage}>
        {fleetCommandTypes.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
      </select>

      <label className="mt-3 block text-xs font-medium">Reason</label>
      <textarea className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs" value={reason} onChange={(event) => setReason(event.target.value)} disabled={!canManage} />

      <div className="mt-3 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-border/60 bg-background/20 p-2">
        {healthyAgents.slice(0, 80).map((agent) => (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-primary/[0.04]" key={agent.agentId}>
            <input checked={selected.includes(agent.agentId)} onChange={() => toggle(agent.agentId)} type="checkbox" disabled={!canManage || (!selected.includes(agent.agentId) && selected.length >= 50)} />
            <span className="min-w-0 flex-1 truncate">{agent.hostname}</span>
            <span className="text-xs text-muted-foreground">{agent.healthScore}/100</span>
          </label>
        ))}
      </div>

      <label className="mt-3 flex items-center gap-2 text-xs">
        <input checked={effectiveDryRun} disabled={!canManage || !commandIsSafeDirect} onChange={(event) => setDryRun(event.target.checked)} type="checkbox" />
        Dry-run / blast-radius preview
      </label>
      {!commandIsSafeDirect ? <p className="mt-2 text-xs leading-4 text-warning">High-impact action selected: fleet UI is forced to dry-run. Use the per-endpoint governed workflow for approval and execution.</p> : null}
      <p className="mt-2 text-xs leading-4 text-muted-foreground">Process termination is available only from an endpoint's exact-instance response control.</p>

      <Button className="mt-4 w-full" disabled={!canManage || !selected.length || submitting || reason.trim().length < 8} onClick={submit}>
        {effectiveDryRun ? <ShieldCheck /> : <PlayCircle />}{submitting ? "Submitting…" : effectiveDryRun ? `Preview ${selected.length} endpoint(s)` : `Launch ${selected.length} endpoint(s)`}
      </Button>
      {notice ? <p className="mt-3 text-xs leading-5 text-muted-foreground">{notice}</p> : null}
      <p className="mt-4 text-xs text-muted-foreground">Recent campaigns: {campaigns.length}</p>
    </section>
  );
}
