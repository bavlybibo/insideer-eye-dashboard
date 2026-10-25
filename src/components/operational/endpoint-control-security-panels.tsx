"use client";

import { Activity, Boxes, CheckCircle2, CircleAlert, GitBranch, Search, ShieldAlert, Waypoints } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import type { AgentExposureSummary, AgentP0Readiness as AgentRuntimeReadiness, ManagedAgentRecord, StoredAgentHeartbeat } from "@/types/agent-control-plane";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

function useJson<T>(url?: string) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!url) return;
    let active = true;
    setLoading(true);
    setError(undefined);
    fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message ?? "Request failed.");
        return payload?.data as T;
      })
      .then((value) => { if (active) setData(value); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Request failed."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [url]);
  return { data, error, loading };
}

function EndpointDataState({ loading, error, description, state = "not-collected" }: { loading: boolean; error?: string; description?: string; state?: "observed-zero" | "no-data-window" | "not-collected" | "provider-unavailable" | "permission-denied" | "not-configured" }) {
  if (loading) return <DataState className="m-4" compact state="loading" title="Loading endpoint evidence" />;
  if (error) return <DataState className="m-4" compact state="error" description={error} title="Endpoint evidence could not be loaded" />;
  return <DataState className="m-4" compact state={state} description={description} />;
}

export function DetectionOperationsView({ agent }: { agent: ManagedAgentRecord }) {
  const { data, error, loading } = useJson<NormalizedTelemetryEvent[]>(`/api/agents/${encodeURIComponent(agent.id)}/events`);
  const events = useMemo(() => (data ?? []).filter((event) => event.eventType === "alert_raised" || event.severity === "critical" || event.severity === "high" || typeof event.metadata?.detectionRuleId === "string").slice(0, 40), [data]);
  if (!events.length) return <EndpointDataState loading={loading} error={error} description="No Detection Core findings have been ingested for this endpoint." state="not-collected" />;
  return <div className="grid gap-3 p-4">
    <div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold">Detection Core</h3><p className="text-xs text-muted-foreground">Normalized v2 evidence, explainable risk, MITRE context and causality.</p></div><StatusLabel tone="info">{events.length} recent</StatusLabel></div>
    {events.map((event) => {
      const score = typeof event.metadata?.explainableRiskScore === "number" ? event.metadata.explainableRiskScore : 0;
      const ruleId = typeof event.metadata?.detectionRuleId === "string" ? event.metadata.detectionRuleId : "Context event";
      return <article className="rounded-xl border border-border/65 bg-background/25 p-3" key={event.eventId}>
        <div className="flex flex-wrap items-center gap-2"><ShieldAlert className="size-4 text-primary"/><strong className="text-xs">{ruleId}</strong><StatusLabel tone={event.severity === "critical" || event.severity === "high" ? "danger" : event.severity === "medium" ? "warning" : "info"}>{event.severity}</StatusLabel><span className="ml-auto text-xs text-muted-foreground">Risk {score}/100</span></div>
        <p className="mt-2 text-xs">{event.normalized?.action ?? event.eventType} · {event.process?.name ?? event.destination?.domain ?? event.file?.name ?? agent.hostname}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">{event.mitre?.map((item) => <StatusLabel key={`${event.eventId}-${item.techniqueId}`} tone="neutral">{item.techniqueId}</StatusLabel>)}{event.causality?.id ? <StatusLabel tone="info">{event.causality.id.slice(0, 22)}</StatusLabel> : null}</div>
      </article>;
    })}
  </div>;
}

export function InvestigationView({ agent }: { agent: ManagedAgentRecord }) {
  const { data: events, error, loading } = useJson<NormalizedTelemetryEvent[]>(`/api/agents/${encodeURIComponent(agent.id)}/events`);
  const causalityId = useMemo(() => events?.find((event) => event.causality?.id)?.causality?.id, [events]);
  const timeline = useJson<{ causalityId: string; items: Array<{ eventId: string; occurredAt: string; title: string; severity: string; riskScore: number; mitreTechniques: string[] }> }>(causalityId ? `/api/dashboard/investigations/${encodeURIComponent(causalityId)}/timeline` : undefined);
  const graph = useJson<{ causalityId: string; nodes: Array<{ id: string; nodeType: string; label: string; riskScore: number }>; edges: Array<{ source: string; target: string; relation: string }> }>(causalityId ? `/api/dashboard/investigations/${encodeURIComponent(causalityId)}/graph` : undefined);
  if (!causalityId) return <EndpointDataState loading={loading} error={error} description="No correlated causality chain has been ingested for this endpoint yet." state="not-collected" />;
  return <div className="grid gap-4 p-4 xl:grid-cols-[1.2fr_.8fr]">
    <section className="rounded-xl border border-border/65 bg-background/25 p-3">
      <div className="flex items-center gap-2">
      <Activity className="size-4 text-primary"/>
      <h3 className="text-sm font-semibold">Investigation timeline</h3>
      <StatusLabel tone="info">{timeline.data?.items.length ?? 0} events</StatusLabel>
      </div>
      <p className="mt-1 text-xs font-mono text-muted-foreground">{causalityId}</p>
      <div className="mt-3 space-y-2">{timeline.data?.items.map((item) => <div className="rounded-lg border border-border/55 bg-card/35 p-2.5" key={item.eventId}>
      <div className="flex items-center gap-2">
      <strong className="text-xs">{item.title}</strong>
      <StatusLabel tone={item.severity === "critical" || item.severity === "high" ? "danger" : "neutral"}>{item.severity}</StatusLabel>
      <span className="ml-auto text-xs">{item.riskScore}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{new Date(item.occurredAt).toLocaleString()} {item.mitreTechniques.length ? `· ${item.mitreTechniques.join(", ")}` : ""}</p>
      </div>) ?? <EndpointDataState loading={timeline.loading} error={timeline.error} description="No investigation timeline evidence is available in the current scope." state="no-data-window" />}</div>
      </section>
    <section className="rounded-xl border border-border/65 bg-background/25 p-3">
      <div className="flex items-center gap-2">
      <GitBranch className="size-4 text-primary"/>
      <h3 className="text-sm font-semibold">Causality graph</h3>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
      <div className="rounded-lg border border-border/55 p-3">
      <span className="text-xs text-muted-foreground">Entities</span>
      <strong className="mt-1 block text-2xl">{graph.data?.nodes.length ?? 0}</strong>
      </div>
      <div className="rounded-lg border border-border/55 p-3">
      <span className="text-xs text-muted-foreground">Relationships</span>
      <strong className="mt-1 block text-2xl">{graph.data?.edges.length ?? 0}</strong>
      </div>
      </div>
      <div className="mt-3 space-y-1.5">{graph.data?.nodes.slice(0, 12).map((node) => <div className="flex items-center gap-2 rounded-lg border border-border/45 px-2.5 py-2" key={node.id}>
      <Waypoints className="size-3.5 text-primary"/>
      <span className="min-w-0 flex-1 truncate text-xs">{node.label}</span>
      <StatusLabel tone="neutral">{node.nodeType}</StatusLabel>
      <span className="text-xs">{node.riskScore}</span>
      </div>)}</div>
      </section>
  </div>;
}

export function ExposureView({ agent }: { agent: ManagedAgentRecord }) {
  const { data, error, loading } = useJson<AgentExposureSummary>(`/api/agents/${encodeURIComponent(agent.id)}/exposure`);
  if (!data?.inventory) return <EndpointDataState loading={loading} error={error} description="Software inventory has not reached the control plane yet." state="not-collected" />;
  const findings = data.assessment?.findings ?? [];
  return <div className="grid gap-4 p-4">
    <div className="grid gap-2 sm:grid-cols-4"><Metric label="Installed software" value={data.inventory.items.length}/><Metric label="Exposure findings" value={findings.length}/><Metric label="Unsupported" value={data.assessment?.unsupportedSoftwareCount ?? data.inventory.items.length}/><Metric label="Provider" value={data.providerConfigured ? data.assessment?.provider ?? "configured" : "not configured"}/></div>
    {!data.providerConfigured ? <div className="rounded-xl border border-warning/25 bg-warning/[0.05] p-3 text-xs"><strong>Provider enrichment is not configured.</strong><p className="mt-1 text-muted-foreground">Inventory is stored and huntable, but INSIDEER EYE will not guess CVEs. Connect a governed provider feed before vulnerability findings are claimed.</p></div> : null}
    <div className="overflow-hidden rounded-xl border border-border/65"><div className="grid grid-cols-[1.4fr_.8fr_.7fr] gap-2 border-b border-border/55 bg-background/30 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground"><span>Software</span><span>Version</span><span>Scope</span></div>{data.inventory.items.slice(0, 60).map((item) => <div className="grid grid-cols-[1.4fr_.8fr_.7fr] gap-2 border-b border-border/40 px-3 py-2 text-xs last:border-0" key={item.softwareId}><span className="truncate"><strong>{item.name}</strong><small className="block truncate text-xs text-muted-foreground">{item.vendor}</small></span><span>{item.version || "—"}</span><span>{item.scope}</span></div>)}</div>
  </div>;
}

function Metric({ label, value }: { label: string; value: string | number }) { return <div className="rounded-xl border border-border/60 bg-background/25 p-3"><span className="text-xs uppercase tracking-[.08em] text-muted-foreground">{label}</span><strong className="mt-1 block truncate text-lg">{value}</strong></div>; }

export function EnterpriseView({ agent }: { agent: ManagedAgentRecord }) {
  const { data, error, loading } = useJson<StoredAgentHeartbeat[]>(`/api/agents/${encodeURIComponent(agent.id)}/heartbeats`);
  const latest = data?.[0];
  const enterprise = latest?.enterprise;
  if (!enterprise) return <EndpointDataState loading={loading} error={error} description="No enterprise endpoint posture has been reported yet." state="not-collected" />;
  return <div className="grid gap-4 p-4">
    <div className="flex items-center gap-2">
    <Boxes className="size-4 text-primary"/>
    <h3 className="text-sm font-semibold">Enterprise endpoint posture</h3>
    <StatusLabel tone={enterprise.healthScore >= 80 ? "success" : enterprise.healthScore >= 60 ? "warning" : "danger"}>{enterprise.healthScore}/100</StatusLabel>
    </div>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
    <Metric label="Fleet health" value={enterprise.healthState}/>
    <Metric label="Tamper" value={enterprise.tamperState}/>
    <Metric label="Performance" value={enterprise.performanceState}/>
    <Metric label="Transport" value={enterprise.transportState}/>
    <Metric label="Update ring" value={enterprise.updateRing}/>
    <Metric label="Update state" value={enterprise.updateState}/>
    <Metric label="Deployment" value={enterprise.deploymentState}/>
    <Metric label="Agent" value={latest?.agent.version ?? agent.version}/>
    </div>
    </div>;
}

export function HuntingView({ agent }: { agent: ManagedAgentRecord }) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [message, setMessage] = useState("Run a bounded read-only query against normalized endpoint events.");
  const [loading, setLoading] = useState(false);
  async function run() {
    setLoading(true);
    try {
      const response = await fetch("/api/dashboard/hunting/query", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ table: "EndpointEvents", timeRangeHours: 24, filters: [{ field: "DeviceId", operator: "eq", value: agent.deviceId }], project: ["Timestamp", "Category", "Action", "CausalityId", "RiskScore"], limit: 100, actor: "Endpoint Control" }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Hunting query failed.");
      setRows(payload?.data?.rows ?? []);
      setMessage(`${payload?.data?.audit?.rowCount ?? 0} rows · audited read-only query · 24h window`);
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Hunting query failed."); }
    finally { setLoading(false); }
  }
  return <div className="grid gap-3 p-4">
    <div className="flex flex-wrap items-center gap-3">
    <div className="min-w-0 flex-1">
    <div className="flex items-center gap-2">
    <Search className="size-4 text-primary"/>
    <h3 className="text-sm font-semibold">Endpoint hunting</h3>
    </div>
    <p className="mt-1 text-xs text-muted-foreground">{message}</p>
    </div>
    <Button onClick={run} disabled={loading} size="sm">{loading ? "Querying…" : "Run 24h endpoint hunt"}</Button>
    </div>
    <DataTable<Record<string, unknown>>
      ariaLabel="Endpoint hunt results"
      columns={[
        { key: "time", header: "Time", cell: (row) => String(row.Timestamp ?? "") },
        { key: "category", header: "Category", cell: (row) => String(row.Category ?? "") },
        { key: "action", header: "Action", cell: (row) => String(row.Action ?? "") },
        { key: "causality", header: "Causality", className: "font-mono", cell: (row) => <span className="block max-w-52 truncate" title={String(row.CausalityId ?? "")}>{String(row.CausalityId ?? "")}</span> },
        { key: "risk", header: "Risk", cell: (row) => String(row.RiskScore ?? 0) },
      ]}
      density="dense"
      emptyState={<DataState compact state="observed-zero" title="0 query results" description="The query completed and returned zero matching endpoint events." />}
      getRowKey={(row) => `${String(row.Timestamp)}-${String(row.CausalityId ?? "")}`}
      rows={rows}
      showFieldbar={false}
    />
    </div>;
}

export function RuntimeReadinessView({ agent }: { agent: ManagedAgentRecord }) {
  const { data, error, loading } = useJson<AgentRuntimeReadiness>(
    `/api/agents/${encodeURIComponent(agent.id)}/p0-readiness`,
  );
  if (!data) {
    return <EndpointDataState loading={loading} error={error} description="Runtime readiness evidence is not available yet." state="not-collected" />;
  }
  const tone = data.overall === "ready" ? "success" : data.overall === "blocked" ? "danger" : "warning";
  return (
    <div className="grid gap-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {data.overall === "ready"
              ? <CheckCircle2 className="size-4 text-success" />
              : <CircleAlert className="size-4 text-warning" />}
            <h3 className="text-sm font-semibold">Runtime readiness</h3>
            <StatusLabel tone={tone}>{data.overall}</StatusLabel>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Live PostgreSQL evidence for the Dashboard-to-Agent control path. High-impact commands are never auto-exercised.
          </p>
        </div>
        <StatusLabel tone="info">{data.commandEvidence.contractTypes}/23 commands</StatusLabel>
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        {data.checks.map((check) => (
          <article className="rounded-xl border border-border/60 bg-background/25 p-3" key={check.id}>
            <div className="flex items-center gap-2">
              <strong className="text-xs">{check.label}</strong>
              <StatusLabel
                tone={check.state === "pass" ? "success" : check.state === "fail" ? "danger" : "warning"}
              >
                {check.state}
              </StatusLabel>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">{check.detail}</p>
          </article>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <Metric label="Verified results" value={data.commandEvidence.liveVerifiedResults} />
        <Metric label="Live command types" value={data.commandEvidence.liveTerminalTypes.length} />
        <Metric label="Queue depth" value={data.reconnectEvidence.currentQueueDepth} />
        <Metric label="Largest HB gap" value={`${data.reconnectEvidence.largestHeartbeatGapSeconds}s`} />
      </div>
    </div>
  );
}
