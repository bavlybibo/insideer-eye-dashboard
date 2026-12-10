"use client";

import { Download, RadioTower, RefreshCw, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { ObservationDivider, ObservationMark } from "@/components/experience/insideer-eye-system";
import { CompetitiveWorkspaceHeader, WorkspacePulse } from "@/components/experience/competitive-workspace";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { AgentBackendReadinessPanel } from "@/features/agents/components/agent-backend-readiness";
import { AgentEnrollmentDrawer } from "@/features/agents/components/agent-enrollment-drawer";
import { AgentFleetField, type AgentFailureCluster } from "@/features/agents/components/agent-fleet-field";
import { AgentFleetView } from "@/features/agents/components/agent-fleet-experience";
import {
  AgentCommandOperationsView,
  AgentEnrollmentLifecycleView,
  AgentReleaseRingsView,
} from "@/features/agents/components/agent-operations-views";
import { formatUtcDateTime } from "@/lib/format";
import type { AgentManagementWorkspaceData, AgentOperatingSystem } from "@/types/agent-management";

export type AgentTab = "fleet" | "enrollments" | "commands" | "releases" | "readiness";

function formatObservedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatUtcDateTime(date);
}

export function AgentManagementWorkspace({
  data,
  canManage,
  canEnroll,
  canViewReadiness,
}: {
  data: AgentManagementWorkspaceData;
  canManage: boolean;
  canEnroll: boolean;
  canViewReadiness: boolean;
}) {
  const [tab, setTab] = useState<AgentTab>("fleet");
  const [enrollmentOpen, setEnrollmentOpen] = useState(false);
  const [fleetCluster, setFleetCluster] = useState<AgentFailureCluster | null>(null);
  const tabs = [
    { value: "fleet" as const, label: "Fleet", count: data.agents.length },
    { value: "enrollments" as const, label: "Enrollments", count: data.enrollments.length },
    { value: "commands" as const, label: "Commands", count: data.commands.length },
    { value: "releases" as const, label: "Releases", count: data.releases.length },
    ...(canViewReadiness
      ? [{ value: "readiness" as const, label: "Backend readiness", count: data.readiness.items.length }]
      : []),
  ];
  const truthState = data.dataFreshnessKind === "simulated" ? "demo" : data.externalServiceConnected ? "live" : "stale";

  return (
    <PageContainer className="v25-agents-page agent-control-plane-page ie-primary-workspace pb-14">
      <CompetitiveWorkspaceHeader
        anatomy="agents"
        actions={
          <>
            <Button onClick={() => window.location.reload()} variant="outline">
              <RefreshCw /> Refresh
            </Button>
            <Button
              disabled={!canEnroll}
              onClick={() => setEnrollmentOpen(true)}
              title={canEnroll ? "Create an enrollment" : "Your role cannot create enrollments."}
            >
              <Download /> Enroll agent
            </Button>
          </>
        }
        description="Operate deployment, connectivity, sensor health and controlled commands from one fleet narrative."
        eyebrow="Endpoint control plane"
        icon={RadioTower}
        meta={
          <>
            <span>{data.providerLabel}</span>
            <span>
              {truthState === "live"
                ? "Provider-backed"
                : truthState === "demo"
                  ? "Provider not configured"
                  : "Provider degraded"}
            </span>
            <span>Observed {formatObservedAt(data.service.lastObservedAt)}</span>
            <span>{data.activeProviderMode}</span>
          </>
        }
        title="Agents"
      />

      {data.agents.length > 0 ? (
        <AgentFleetField
          canManage={canManage}
          data={data}
          selectedClusterId={fleetCluster?.id}
          onSelectCluster={(cluster) => {
            setFleetCluster((current) => (current?.id === cluster.id ? null : cluster));
            setTab("fleet");
            requestAnimationFrame(() => {
              document.getElementById("agent-fleet-matrix")?.focus({ preventScroll: true });
              document.getElementById("agent-fleet-matrix")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }}
        />
      ) : (
        <p role="status" className="analyst-notice mt-4">
          No Agent is enrolled in this environment. Platform and sensor availability require actual endpoint
          observations.
        </p>
      )}

      {data.agents.length > 0 ? (
        <WorkspacePulse
          anatomy="agents"
          className="mt-4"
          description="Connectivity, telemetry and command authority in one fleet-level readout."
          items={[
            {
              id: "policy",
              label: "Policy acknowledgement",
              value: `${data.summary.policyAcknowledgementPercent}%`,
              detail: "Provider-reported fleet summary",
              tone: data.summary.policyAcknowledgementPercent >= 90 ? "success" : "warning",
            },
            {
              id: "telemetry",
              label: "Telemetry coverage",
              value: `${data.summary.telemetryCoveragePercent}%`,
              detail: "Sensors reporting into scope",
              tone: data.summary.telemetryCoveragePercent >= 90 ? "success" : "warning",
            },
            {
              id: "service",
              label: "Service state",
              value: data.service.label,
              detail: data.externalServiceConnected ? "Connectivity observed" : "External service unavailable",
              tone: data.externalServiceConnected ? "success" : "warning",
            },
            {
              id: "authority",
              label: "Authority",
              value: canManage ? "Managed" : "View only",
              detail: canManage ? "Governed commands available" : "No command permission",
              tone: canManage ? "info" : "neutral",
            },
          ]}
          segments={[
            { id: "healthy", label: "Connected", value: data.summary.healthy, tone: "success" },
            { id: "attention", label: "Attention", value: data.summary.attention, tone: "warning" },
            { id: "offline", label: "Offline", value: data.summary.offline, tone: "critical" },
            { id: "enrolling", label: "Enrolling", value: data.summary.enrolling, tone: "info" },
          ]}
          title="Fleet signal"
        />
      ) : null}

      <div className="agent-workstream-bar ie-agent-tabs flex flex-col gap-3 ie-divider-bottom pb-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs ariaLabel="Agent Control Plane sections" items={tabs} value={tab} onValueChange={setTab} />
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>
            <ShieldCheck className="mr-1 inline size-3.5" />
            Commands remain governed and auditable
          </span>
        </div>
      </div>

      <main className="agent-workstream-content min-h-0 pt-3">
        {tab === "fleet" ? (
          <AgentFleetView
            data={data}
            clusterFilter={
              fleetCluster
                ? { id: fleetCluster.id, label: fleetCluster.label, agentIds: fleetCluster.agentIds }
                : undefined
            }
            onClearCluster={() => setFleetCluster(null)}
          />
        ) : null}
        {tab === "enrollments" ? <AgentEnrollmentLifecycleView rows={data.enrollments} /> : null}
        {tab === "commands" ? <AgentCommandOperationsView commands={data.commands} /> : null}
        {tab === "releases" ? <AgentReleaseRingsView releases={data.releases} /> : null}
        {tab === "readiness" && canViewReadiness ? <AgentBackendReadinessPanel readiness={data.readiness} /> : null}
      </main>

      <details className="analyst-disclosure mt-4">
        <summary>Platform inventory, releases & enrollment history</summary>
        <div>
          <FleetOperationsOverview data={data} />
        </div>
      </details>

      <AgentEnrollmentDrawer open={enrollmentOpen} onOpenChange={setEnrollmentOpen} data={data} />
    </PageContainer>
  );
}

function FleetOperationsOverview({ data }: { data: AgentManagementWorkspaceData }) {
  const osRows = useMemo(
    () =>
      (["windows", "linux", "macos"] as AgentOperatingSystem[]).map((os) => ({
        os,
        total: data.agents.filter((agent) => agent.os === os).length,
        healthy: data.agents.filter((agent) => agent.os === os && agent.status === "healthy").length,
        drift: data.agents.filter((agent) => agent.os === os && agent.version !== agent.latestVersion).length,
      })),
    [data.agents],
  );
  const activeEnrollment = data.enrollments.find(
    (item) => !["connected", "expired", "cancelled", "failed"].includes(item.state),
  );
  const enrollmentSteps = ["contract_generated", "awaiting_deployment", "waiting_for_heartbeat", "connected"] as const;
  const activeEnrollmentStep = activeEnrollment
    ? Math.max(0, enrollmentSteps.indexOf(activeEnrollment.state as (typeof enrollmentSteps)[number]))
    : -1;
  const rollout = [...data.releases].sort((a, b) => b.adoptionPercent - a.adoptionPercent).slice(0, 3);
  return (
    <section className="ie-agent-operations-map" aria-label="Agent fleet operations overview">
      <div className="ie-agent-platform-map">
        <ObservationDivider label="Fleet map" trailing={<span>{data.agents.length} managed</span>} />
        {osRows.map((row) => (
          <article key={row.os}>
            <span>
              <ObservationMark compact tone={!row.total ? "info" : row.drift ? "warning" : "success"} />
            </span>
            <div>
              <strong>{row.os}</strong>
              <p>{row.total ? `${row.healthy}/${row.total} healthy` : "No endpoint observed"}</p>
            </div>
            <small>{row.drift} version drift</small>
          </article>
        ))}
      </div>
      <div className="ie-agent-rollout-waves">
        <ObservationDivider label="Version rollout waves" />
        {rollout.map((release) => (
          <article key={release.id}>
            <div>
              <strong>v{release.version}</strong>
              <span>
                {release.channel} · {release.os}
              </span>
            </div>
            <div className="ie-rollout-track">
              <span style={{ width: `${release.adoptionPercent}%` }} />
            </div>
            <small>
              {release.adoptionPercent}% · {release.signatureStatus}
            </small>
          </article>
        ))}
        {rollout.length === 0 ? <p className="ie-inline-empty">No release wave was returned.</p> : null}
      </div>
      <div className="ie-agent-enrollment-journey">
        <ObservationDivider label="Enrollment journey" />
        {activeEnrollment ? (
          <>
            <strong>{activeEnrollment.hostname}</strong>
            <p>
              {activeEnrollment.department} · {activeEnrollment.site}
            </p>
            <ol>
              {enrollmentSteps.map((step, index) => (
                <li
                  className={
                    index === activeEnrollmentStep ? "is-current" : index < activeEnrollmentStep ? "is-complete" : ""
                  }
                  key={step}
                >
                  <span />
                  <small>{step.replaceAll("_", " ")}</small>
                </li>
              ))}
            </ol>
            <footer>Current state: {activeEnrollment.state.replaceAll("_", " ")}</footer>
          </>
        ) : (
          <p className="ie-inline-empty">No active enrollment is waiting for deployment or heartbeat.</p>
        )}
      </div>
    </section>
  );
}

export const AgentFleetWorkspace = AgentManagementWorkspace;
