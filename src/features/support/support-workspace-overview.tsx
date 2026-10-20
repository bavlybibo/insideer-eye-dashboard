"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { WorkspacePriorityStrip } from "@/components/experience/workspace-polish";
import { StatusLabel } from "@/components/ui/badge";
import type { SupportQueueFilter, SupportQueueSummary, SupportRealtimeStatus } from "@/types/support";

type Props = {
  summary: SupportQueueSummary;
  observedAt: string;
  filter: SupportQueueFilter;
  onFilter: (filter: SupportQueueFilter) => void;
  contextIncidentId?: string;
  realtimeStatus: SupportRealtimeStatus;
  lastRealtimeAt?: string;
};

export function SupportWorkspaceOverview({ summary, observedAt, filter, onFilter, contextIncidentId, realtimeStatus, lastRealtimeAt }: Props) {
  const queueViews: Array<{ label: string; value: number; filter: SupportQueueFilter }> = [
    { label: "All open", value: summary.openTickets, filter: "all" },
    { label: "Needs IT", value: summary.needsIt, filter: "needs_it" },
    { label: "Needs employee", value: summary.needsEmployee, filter: "needs_employee" },
    { label: "Urgent", value: summary.urgent, filter: "urgent" },
    { label: "Awaiting read", value: summary.unread, filter: "awaiting_read" },
    { label: "Remote", value: summary.activeRemoteSessions, filter: "remote" },
    { label: "Unassigned", value: summary.unassignedTickets, filter: "unassigned" },
    { label: "SLA risk", value: summary.slaAtRisk + summary.slaBreached, filter: "sla_risk" },
  ];

  return (
    <>
      <header className="soc-compact-header support-compact-header">
        <div>
          <p className="soc-compact-eyebrow">Operations · Employee support</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1>Support Operations</h1>
            <StatusLabel tone="success"><ShieldCheck className="size-3.5" />Attended access</StatusLabel>
            <StatusLabel tone={realtimeStatus === "live" ? "success" : realtimeStatus === "paused" ? "info" : "warning"}>Realtime {realtimeStatus}</StatusLabel>
          </div>
          <p>
            Prioritize requests that need IT action or SLA attention, then keep conversation, identity, endpoint, and
            governed remote-session truth in one workspace.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span><b>{summary.needsIt}</b> needs IT</span>
          <span><b>{summary.urgent}</b> urgent</span>
          <span><b>{summary.slaAtRisk + summary.slaBreached}</b> SLA attention</span>
          <span><b>{summary.activeRemoteSessions}</b> attended sessions</span>
        </div>
      </header>

      <div className="support-observation-line">
        <span suppressHydrationWarning>Observed {new Date(observedAt).toLocaleTimeString()}</span>
        <span suppressHydrationWarning>
          {lastRealtimeAt ? `Last realtime update ${new Date(lastRealtimeAt).toLocaleTimeString()}` : "Awaiting realtime update"}
        </span>
        <span>{summary.unassignedTickets} unassigned</span>
      </div>

      <WorkspacePriorityStrip
        className="mt-3"
        description="Resolve employee-blocking and time-sensitive requests before narrowing the operational queue."
        items={[
          { id: "urgent", label: "Urgent requests", value: summary.urgent, detail: `${summary.openTickets} total open`, tone: summary.urgent ? "critical" : "success" },
          { id: "sla", label: "SLA attention", value: summary.slaAtRisk + summary.slaBreached, detail: `${summary.slaBreached} already breached`, tone: summary.slaBreached ? "critical" : summary.slaAtRisk ? "warning" : "success" },
          { id: "needs-it", label: "Needs IT", value: summary.needsIt, detail: `${summary.unassignedTickets} unassigned`, tone: summary.needsIt ? "warning" : "success" },
          { id: "remote", label: "Attended sessions", value: summary.activeRemoteSessions, detail: "Consent-bound remote support", tone: summary.activeRemoteSessions ? "info" : "neutral" },
        ]}
      />

      <section className="mt-3 rounded-xl border border-border/65 bg-card/45 p-3" aria-label="Support queue views">
        <div className="flex max-w-full gap-1.5 overflow-x-auto pb-1">
          {queueViews.map((metric) => (
            <button
              className={`shrink-0 rounded-lg border px-3 py-2 text-left transition ${filter === metric.filter ? "border-primary/35 bg-primary/[0.08]" : "border-border/60 bg-background/30 hover:bg-accent/35"}`}
              key={metric.label}
              onClick={() => onFilter(metric.filter)}
              type="button"
            >
              <span className="text-xs text-muted-foreground">{metric.label}</span>
              <strong className="ml-2 text-sm">{metric.value}</strong>
            </button>
          ))}
        </div>
      </section>

      {contextIncidentId ? (
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-warning/25 bg-warning/[0.06] px-4 py-3 text-sm">
          <div>
            <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-warning" />Incident communication context</div>
            <p className="mt-1 text-xs text-muted-foreground">Opened from incident {contextIncidentId}. Nothing was sent automatically; verify the selected request before messaging or requesting remote access.</p>
          </div>
          <Link className="text-xs font-medium text-primary hover:underline" href={`/incidents/${encodeURIComponent(contextIncidentId)}`}>Back to incident →</Link>
        </div>
      ) : null}
    </>
  );
}
