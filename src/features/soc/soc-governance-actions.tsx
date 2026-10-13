"use client";

import { useState } from "react";
import { DatabaseZap, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { HuntingQueryInput } from "@/types/agent-control-plane";
import type { SocFleetRow } from "@/types/soc";

const huntTemplates: Array<{ name: string; query: HuntingQueryInput }> = [
  {
    name: "Critical detections · 24h",
    query: {
      table: "DetectionFindings",
      timeRangeHours: 24,
      filters: [{ field: "Severity", operator: "eq", value: "critical" }],
      project: ["Timestamp", "EventId", "RuleId", "Severity", "RiskScore", "CausalityId"],
      limit: 100,
    },
  },
  {
    name: "High-risk endpoint events · 24h",
    query: {
      table: "EndpointEvents",
      timeRangeHours: 24,
      filters: [{ field: "RiskScore", operator: "gte", value: 70 }],
      project: ["Timestamp", "EventId", "Category", "Action", "CausalityId", "RiskScore", "DeviceId"],
      limit: 150,
    },
  },
  {
    name: "Network causality · 24h",
    query: {
      table: "NetworkEvents",
      timeRangeHours: 24,
      filters: [],
      project: ["Timestamp", "EventId", "ProcessEntityId", "RemoteAddress", "RemotePort", "Protocol", "CausalityId"],
      limit: 150,
    },
  },
];

export function SocGovernanceActions({
  agents,
  canManageHunts,
  canSyncExposure,
}: {
  agents: SocFleetRow[];
  canManageHunts: boolean;
  canSyncExposure: boolean;
}) {
  const [agentId, setAgentId] = useState(agents[0]?.agentId ?? "");
  const [templateIndex, setTemplateIndex] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"exposure" | "hunt" | "">("");

  async function syncExposure() {
    if (!canSyncExposure || !agentId) return;
    setBusy("exposure");
    setNotice("Refreshing provider evidence for the selected Agent…");
    try {
      await apiRequest(API_CONTRACTS.soc.exposureSync, {
        method: "POST",
        body: JSON.stringify({ agentId, forceRefresh: true }),
      }, { idempotencyKey: crypto.randomUUID(), timeoutMs: 30_000 });
      setNotice("Exposure refresh completed. Reload the SOC view to read the persisted assessment.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Exposure provider refresh failed.");
    } finally {
      setBusy("");
    }
  }

  async function saveHunt() {
    if (!canManageHunts) return;
    const template = huntTemplates[templateIndex]!;
    setBusy("hunt");
    setNotice("Saving bounded hunt…");
    try {
      await apiRequest(API_CONTRACTS.soc.hunts, {
        method: "POST",
        body: JSON.stringify({
          name: template.name,
          description: "SOC Operations starter hunt. Edit or execute it from the hunting workflow.",
          visibility: "team",
          query: template.query,
        }),
      }, { idempotencyKey: crypto.randomUUID() });
      setNotice("Saved hunt created for the current environment.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Saved hunt creation failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="rounded-2xl border border-border/70 bg-card/58 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">SOC data controls</p>
      <h2 className="mt-1 text-sm font-semibold">Provider refresh + saved hunts</h2>

      <label className="mt-4 block text-xs font-medium">Exposure target</label>
      <select
        className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
        value={agentId}
        onChange={(event) => setAgentId(event.target.value)}
        disabled={!canSyncExposure || !agents.length}
      >
        {agents.map((agent) => <option key={agent.agentId} value={agent.agentId}>{agent.hostname} · {agent.version}</option>)}
      </select>
      <Button className="mt-2 w-full" disabled={!canSyncExposure || !agentId || busy !== ""} onClick={syncExposure} variant="secondary">
        <DatabaseZap />{busy === "exposure" ? "Refreshing…" : "Refresh NVD / KEV evidence"}
      </Button>

      <label className="mt-4 block text-xs font-medium">Saved hunt template</label>
      <select
        className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
        value={templateIndex}
        onChange={(event) => setTemplateIndex(Number(event.target.value))}
        disabled={!canManageHunts}
      >
        {huntTemplates.map((template, index) => <option key={template.name} value={index}>{template.name}</option>)}
      </select>
      <Button className="mt-2 w-full" disabled={!canManageHunts || busy !== ""} onClick={saveHunt} variant="secondary">
        <Save />{busy === "hunt" ? "Saving…" : "Save team hunt"}
      </Button>
      {notice ? <p className="mt-3 text-xs leading-5 text-muted-foreground">{notice}</p> : null}
    </section>
  );
}
