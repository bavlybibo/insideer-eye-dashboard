"use client";

import {
  Accessibility,
  Activity,
  Clock3,
  Gauge,
  RefreshCw,
  ShieldCheck,
  TestTube2,
} from "lucide-react";

import { WorkspacePriorityStrip } from "@/components/experience/workspace-polish";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { PlatformHealthActionsPanel } from "@/features/soc/platform-health-actions-panel";
import { SocRealtimeIndicator } from "@/features/soc/soc-realtime-indicator";
import type { getPlatformHealth } from "@/services/soc/platform-health.service";

type Readiness = Awaited<ReturnType<typeof getPlatformHealth>>;

function tone(state: "ready" | "attention" | "blocked") {
  if (state === "ready") return "success" as const;
  if (state === "attention") return "warning" as const;
  return "danger" as const;
}

function sloTone(state: "healthy" | "degraded" | "breached") {
  if (state === "healthy") return "success" as const;
  if (state === "degraded") return "warning" as const;
  return "danger" as const;
}

function formatSlo(value: number, unit: "percent" | "ms") {
  if (unit === "percent") return `${value.toFixed(1)}%`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}s`;
  return `${Math.round(value)}ms`;
}

export function PlatformHealthWorkspace({
  data,
  canManageHunts,
  canExport,
  canRollout,
}: {
  data: Readiness;
  canManageHunts: boolean;
  canExport: boolean;
  canRollout: boolean;
}) {
  const lastScale = data.evidence.scaleRuns[0];
  const recentDrills = data.evidence.drills.slice(0, 6);
  const ringDrift = data.updateRings.assignments.filter((item) => item.state !== "aligned").length;
  return (
    <PageContainer className="pb-14">
      <section className="rounded-2xl border border-border/70 bg-card/64 p-6 sm:p-7">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone={data.summary.blocked ? "danger" : data.summary.attention ? "warning" : "success"}>
                {data.summary.ready}/{data.summary.total} health checks ready
              </StatusLabel>
              <StatusLabel tone={sloTone(data.slo.overallState)}>24h SLO · {data.slo.overallState}</StatusLabel>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Administration · Platform health</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Platform Health</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Live service health, reliability objectives, update drift and recovery evidence in one operational view.
              Healthy states require retained evidence or a live runtime signal; missing evidence stays visible as a gap.
            </p>
          </div>
          <SocRealtimeIndicator />
        </div>

        <div className="mt-6 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {data.readinessChecks.map((check) => (
            <div className="rounded-xl border border-border/60 bg-background/35 p-3.5" key={check.id}>
              <div className="flex items-center justify-between gap-3">
                <StatusLabel tone={tone(check.state)}>{check.state}</StatusLabel>
                {check.id === "accessibility" ? <Accessibility className="size-4 text-primary" /> : <ShieldCheck className="size-4 text-primary" />}
              </div>
              <strong className="mt-3 block text-sm">{check.label}</strong>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{check.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <WorkspacePriorityStrip
        className="mt-4"
        description="Review blockers and drift before lower-priority operational evidence."
        items={[
          { id: "checks", label: "Blocked checks", value: data.summary.blocked, detail: `${data.summary.attention} additional check(s) need attention`, tone: data.summary.blocked ? "critical" : data.summary.attention ? "warning" : "success" },
          { id: "slo", label: "24h reliability", value: data.slo.overallState, detail: "Current service-objective posture", tone: data.slo.overallState === "breached" ? "critical" : data.slo.overallState === "degraded" ? "warning" : "success" },
          { id: "rings", label: "Update drift", value: ringDrift, detail: `${data.updateRings.assignments.length} managed assignment(s) observed`, tone: ringDrift ? "warning" : "success" },
          { id: "recovery", label: "Recovery drills", value: recentDrills.length, detail: lastScale ? `Latest scale validation: ${lastScale.state}` : "No recent scale validation retained", tone: recentDrills.length && lastScale?.state === "passed" ? "success" : "warning" },
        ]}
      />

      <div className="mt-5 grid gap-5 2xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,.65fr)]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-5" aria-labelledby="slo-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Reliability</p>
                <h2 className="mt-1 text-sm font-semibold" id="slo-title">24-hour service objectives</h2>
              </div>
              <Gauge className="size-4 text-primary" />
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {data.slo.objectives.map((objective) => {
                const percent = objective.unit === "percent"
                  ? Math.min(100, objective.value)
                  : Math.max(0, Math.min(100, 100 - (objective.value / Math.max(objective.target, 1)) * 50));
                return (
                  <div className="rounded-xl border border-border/60 bg-background/30 p-4" key={objective.id}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium">{objective.label}</span>
                      <StatusLabel tone={sloTone(objective.state)}>{objective.state}</StatusLabel>
                    </div>
                    <strong className="mt-2 block text-xl">{formatSlo(objective.value, objective.unit)}</strong>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Target {formatSlo(objective.target, objective.unit)}
                    </p>
                    <div
                      aria-label={`${objective.label} objective progress`}
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={Math.round(percent)}
                      className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                    >
                      <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-border/70 bg-card/58 p-5" aria-labelledby="evidence-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Reliability validation</p>
                <h2 className="mt-1 text-sm font-semibold" id="evidence-title">Scale and recovery evidence</h2>
              </div>
              <TestTube2 className="size-4 text-primary" />
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-border/60 bg-background/30 p-4">
                <div className="flex items-center gap-2"><Activity className="size-4 text-primary" /><strong className="text-sm">Latest scale validation</strong></div>
                {lastScale ? (
                  <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                    <p><StatusLabel tone={lastScale.state === "passed" ? "success" : "warning"}>{lastScale.state}</StatusLabel></p>
                    <p>{lastScale.durationSeconds}s · {lastScale.sampleCount} samples</p>
                    <p>{lastScale.failureCount} failures · p95 health latency {lastScale.p95HealthMs}ms</p>
                    <p>Peak Agent queue depth {lastScale.maxQueueDepth}</p>
                  </div>
                ) : <DataState className="mt-3" compact state="no-data-window" title="No recent scale validation" description="No scale validation evidence is retained in the current window." />}
              </div>
              <div className="rounded-xl border border-border/60 bg-background/30 p-4">
                <div className="flex items-center gap-2"><RefreshCw className="size-4 text-primary" /><strong className="text-sm">Recent recovery drills</strong></div>
                <div className="mt-3 space-y-2">
                  {recentDrills.length ? recentDrills.map((drill) => (
                    <div className="flex items-center justify-between gap-3 text-xs" key={drill.id}>
                      <span className="truncate">{drill.drillType.replaceAll("_", " ")}</span>
                      <StatusLabel tone={drill.state === "passed" ? "success" : drill.state === "failed" ? "danger" : "warning"}>
                        {drill.state}
                      </StatusLabel>
                    </div>
                  )) : <DataState compact state="no-data-window" title="No recovery drill receipts" description="No recovery drill evidence is retained in the current window." />}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border/70 bg-card/58 p-5" aria-labelledby="ring-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Update rings</p>
                <h2 className="mt-1 text-sm font-semibold" id="ring-title">Update ring alignment</h2>
              </div>
              <Clock3 className="size-4 text-primary" />
            </div>
            <div className="mt-4">
              <DataTable<(typeof data.updateRings.assignments)[number]>
                ariaLabel="Managed endpoint update ring alignment"
                columns={[
                  { key: "device", header: "Device", cell: (item) => <span className="font-medium">{item.hostname}</span> },
                  { key: "observed", header: "Observed", cell: (item) => item.observedRing ?? "unknown" },
                  { key: "desired", header: "Desired", cell: (item) => item.desiredRing },
                  { key: "version", header: "Version", cell: (item) => item.observedVersion },
                  { key: "state", header: "State", cell: (item) => <StatusLabel tone={item.state === "aligned" ? "success" : item.state === "blocked" ? "danger" : "warning"}>{item.state}</StatusLabel> },
                ]}
                density="compact"
                getRowKey={(item) => item.agentId}
                rows={data.updateRings.assignments.slice(0, 100)}
                showFieldbar={false}
              />
            </div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              Desired and observed rings are shown separately. Drift is actionable only when the endpoint reports an observed ring that differs from the current deployment plan.
            </p>
          </section>
        </div>

        <div className="space-y-5">
          <PlatformHealthActionsPanel
            canExport={canExport}
            canManageHunts={canManageHunts}
            canRollout={canRollout}
            savedHunts={data.savedHunts}
            schedules={data.schedules}
            updateRings={data.updateRings}
          />
          <section className="rounded-2xl border border-border/70 bg-card/58 p-5" aria-labelledby="schedule-title">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Scheduled hunts</p>
            <h2 className="mt-1 text-sm font-semibold" id="schedule-title">Active schedule state</h2>
            <div className="mt-4 space-y-2">
              {data.schedules.slice(0, 12).map((schedule) => (
                <div className="rounded-xl border border-border/60 bg-background/30 p-3" key={schedule.id}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium">{schedule.savedQueryId}</span>
                    <StatusLabel tone={schedule.state === "enabled" ? "success" : "neutral"}>{schedule.state}</StatusLabel>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Every {schedule.cadenceMinutes} min · next {new Date(schedule.nextRunAt).toLocaleString()}
                  </p>
                </div>
              ))}
              {!data.schedules.length ? <DataState compact state="observed-zero" title="0 scheduled hunts" description="The scheduler source is available and returned zero scheduled hunts." /> : null}
            </div>
          </section>
          <section className="rounded-2xl border border-border/70 bg-card/58 p-5" aria-labelledby="export-title">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Exports</p>
            <h2 className="mt-1 text-sm font-semibold" id="export-title">Recent governed exports</h2>
            <div className="mt-4 space-y-2">
              {data.exports.slice(0, 10).map((item) => (
                <div className="rounded-xl border border-border/60 bg-background/30 p-3" key={item.id}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <strong>{item.resource}.{item.format}</strong>
                    <span>{item.rowCount} rows</span>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">SHA-256 {item.sha256}</p>
                </div>
              ))}
              {!data.exports.length ? <DataState compact state="observed-zero" title="0 governed exports" description="The audit source is available and returned zero governed export records." /> : null}
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
