import {
  Activity,
  ArrowRight,
  BellRing,
  BrainCircuit,
  CircleGauge,
  HardDrive,
  MessageSquareMore,
  Network,
  RadioTower,
  ShieldAlert,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { PageContainer } from "@/components/layout/page-container";
import { EndpointPulse } from "@/features/command/endpoint-pulse";
import { heartbeatAge } from "@/lib/agents/status";
import { DataState } from "@/components/ui/data-state";
import { hasPermission } from "@/config/rbac";
import { BehaviorOperatingSummary } from "@/features/behavior-intelligence/operating-summary";
import { CommandEvidenceLedger } from "@/features/command/command-evidence-ledger";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveSituation } from "@/services/operational-views.service";
import { getSupportQueuePage } from "@/services/support-query.service";

export const dynamic = "force-dynamic";
// R13.4 migration context: WorkspacePriorityStrip / "What needs attention now" became Operational Pulse.
// Network geography was Secondary context and a Geographic reference with "Decorative land reference only";
// it was removed because it did not represent endpoint locations or support an operator decision.

const pivots = [
  { href: "/behavior-intelligence", label: "Behavior Intelligence", detail: "Inspect retained user-days, baselines and source evidence", icon: BrainCircuit },
  {
    href: "/alerts",
    label: "Detection triage",
    detail: "Prioritize by evidence and response readiness",
    icon: BellRing,
  },
  {
    href: "/endpoint-control",
    label: "Endpoint control",
    detail: "Inspect current endpoint truth and governed actions",
    icon: SlidersHorizontal,
  },
  {
    href: "/support",
    label: "Employee support",
    detail: "Join ticket, identity, device and session context",
    icon: MessageSquareMore,
  },
  {
    href: "/agents",
    label: "Fleet operations",
    detail: "Review enrollment, capability and sensor health",
    icon: RadioTower,
  },
  {
    href: "/network",
    label: "Network evidence",
    detail: "Follow represented process-to-destination paths",
    icon: Network,
  },
] as const;
export default async function SituationPage() {
  const user = await requirePagePermission("dashboard.view");
  if (!user) redirect("/login");

  const data = await getLiveSituation(user);
  let support = undefined as Awaited<ReturnType<typeof getSupportQueuePage>> | undefined;
  if (hasPermission(user.role, "support.view") && (process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL)) {
    try {
      support = await getSupportQueuePage(user, { limit: 1 });
    } catch {
      support = undefined;
    }
  }

  const observed = new Date(data.generatedAt);
  const reporting = data.agents.filter((agent) => (heartbeatAge(agent, observed) ?? Infinity) <= data.freshnessSeconds);
  const online = reporting.length;
  const offline = data.agents.filter((agent) => agent.status === "offline").length;
  const queued = data.agents.filter((agent) => agent.queuedTelemetryEvents > 0).length;
  const openIncidents = data.incidents.filter((incident) => incident.status !== "resolved").length;
  const weakEvidence = data.alerts.alerts.filter(
    (alert) =>
      !alert.detectionEvidence ||
      alert.detectionEvidence.integrityState !== "verified" ||
      alert.detectionEvidence.completeness !== "complete",
  ).length;
  const providerIssues = reporting.reduce((n, agent) => n + agent.sensorStates.filter(
    (sensor) => sensor.state === "error" || sensor.state === "degraded",
  ).length, 0);
  const completeView = reporting.length > 0 && reporting.length === data.agents.length;
  const supportAttention = support?.summary.needsIt ?? 0;
  const hasOperatingEvidence = data.agents.length > 0 || data.alerts.alerts.length > 0 || data.incidents.length > 0 || Boolean(support);
  const topAlert = data.alerts.alerts.find((alert) => alert.status !== "resolved");
  const queueRole =
    user.role === "soc_analyst" ? "SOC" : user.role === "it_operator" || user.role === "it_admin" ? "IT" : "ADMIN";
  const showSecurityWork = queueRole === "SOC" || queueRole === "ADMIN";
  const showItWork = queueRole === "IT" || queueRole === "ADMIN";
  const roleQueueCount =
    (showSecurityWork ? data.alerts.summary.open + openIncidents : 0) + (showItWork ? supportAttention + offline + queued : 0);

  return (
    <PageContainer className="command-center pb-16">
      <header className="command-center-header">
        <div>
          <p className="command-center-eyebrow">Operations overview</p>
          <h1>Security overview</h1>
          <p>Priorities, evidence and endpoint delivery</p>
        </div>
        <div className="command-center-clock">
          <span>Snapshot · UTC</span>
          <strong>{observed.toISOString().slice(0, 19).replace("T", " ")}</strong>
          <small>{online ? `${online} ${online === 1 ? "endpoint" : "endpoints"} connected` : "No connected endpoints"}</small>
        </div>
      </header>

      <TruthBar
        label="Command truth"
        items={[
          {
            label: "Open investigations",
            value: String(openIncidents),
            state: openIncidents ? "warning" : "info",
          },
          {
            label: "Evidence quality",
            value: !data.alerts.alerts.length ? "No evidence" : weakEvidence ? `${weakEvidence} need review` : "Verified set",
            state: !data.alerts.alerts.length ? "unavailable" : weakEvidence ? "warning" : "verified",
          },
          {
            label: "Provider issues",
            value: providerIssues ? String(providerIssues) + " to review"
              : !completeView || reporting.some((a) => !a.sensorStates.length) ? "Incomplete" : "None reported",
            state: providerIssues ? "warning" : completeView ? "info" : "unavailable",
          },
          {
            label: "Delivery queues",
            value: queued ? queued + " with backlog" : completeView ? "No backlog reported" : "Incomplete",
            state: queued ? "warning" : completeView ? "info" : "unavailable",
          },
          {
            label: "Fleet current",
            value: `${online}/${data.agents.length} connected`,
            state: online !== data.agents.length || !data.agents.length ? "warning" : "verified",
          },
        ]}
      />

      <DecisionStrip
        label="Next decision"
        title={
          topAlert
            ? topAlert.title
            : openIncidents
              ? `${openIncidents} investigations remain open`
              : !data.agents.length ? "Connect an endpoint to begin" : "No open detection in this view"
        }
        description={
          topAlert
            ? `${topAlert.severity} · ${topAlert.status} · ${topAlert.summary}`
            : !data.agents.length ? "No native endpoint is connected in this environment. Review model results separately from live telemetry." : "Review the latest retained evidence and fleet health."
        }
        tone={topAlert?.severity === "critical" ? "danger" : topAlert || openIncidents || !data.agents.length ? "warning" : "verified"}
        actions={
          <>
            <Link
              className="command-action-primary"
              href={topAlert ? `/alerts/${encodeURIComponent(topAlert.fingerprint)}` : openIncidents ? "/incidents" : "/agents"}
            >
              {topAlert ? "Review detection" : openIncidents ? "Review cases" : "Inspect fleet"} <ArrowRight />
            </Link>
            <Link className="command-action-secondary" href="/incidents">
              Investigations
            </Link>
            <Link className="command-action-secondary" href="/alerts">
              Detection queue
            </Link>
          </>
        }
      />


      <section className="command-pulse" aria-labelledby="operational-pulse-title">
        <div className="command-center-heading">
          <div>
            <span>Operational pulse</span>
            <h2 id="operational-pulse-title">Fleet & assignments</h2>
          </div>
          <Link href="/analytics">
            Open signal analytics <ArrowRight />
          </Link>
        </div>
        <div className="command-change-field">
          <EndpointPulse data={data} canInspect={hasPermission(user.role, "agents.view")} canViewNetwork={hasPermission(user.role, "network.view")} canViewBehavior={hasPermission(user.role, "risk.view")} />
          <aside className="command-decision-queue">
            <header>
              <span>{queueRole} work queue</span>
              <b>{roleQueueCount}</b>
            </header>
            {showSecurityWork && topAlert ? (
              <Link href={`/alerts/${encodeURIComponent(topAlert.fingerprint)}`}>
                <ShieldAlert />
                <span>
                  <strong>{topAlert.title}</strong>
                  <small>
                    {topAlert.severity} · {topAlert.status} ·{" "}
                    {topAlert.detectionEvidence?.completeness ?? "evidence unavailable"}
                  </small>
                </span>
                <ArrowRight />
              </Link>
            ) : null}
            {showSecurityWork && openIncidents ? (
              <Link href="/incidents">
                <TriangleAlert />
                <span>
                  <strong>{openIncidents} investigations remain open</strong>
                  <small>Case ownership and response verification require review</small>
                </span>
                <ArrowRight />
              </Link>
            ) : null}
            {showItWork && supportAttention ? (
              <Link href="/support">
                <MessageSquareMore />
                <span>
                  <strong>{supportAttention} support items need action</strong>
                  <small>Inspect ticket ownership, blockers and SLA deadlines</small>
                </span>
                <ArrowRight />
              </Link>
            ) : null}
            {showItWork && offline ? (
              <Link href="/agents">
                <HardDrive />
                <span>
                  <strong>{offline} {offline === 1 ? "endpoint is" : "endpoints are"} offline</strong>
                  <small>No recent authenticated heartbeat</small>
                </span>
                <ArrowRight />
              </Link>
            ) : null}
            {showItWork && queued > 0 ? (
              <Link href="/agents?focus=queue"><RadioTower /><span><strong>Queued telemetry · {queued} {queued === 1 ? "endpoint" : "endpoints"}</strong>
                <small>Check delivery and last contact before investigating collection gaps.</small></span><ArrowRight /></Link>
            ) : null}
            {showItWork && !support ? <p className="p-4 text-sm text-muted-foreground">Support workload unavailable.</p> : null}
            {roleQueueCount === 0 && (!showItWork || support) ? (
              <DataState
                compact
                state={hasOperatingEvidence ? "observed-zero" : "not-collected"}
                title={hasOperatingEvidence ? `0 active ${queueRole} work items` : "No operating data yet"}
                description={hasOperatingEvidence ? "Current authorized sources returned no owned work for this role queue." : "Connect authorized sources before assessing workload or security state."}
              />
            ) : null}
          </aside>
        </div>
      </section>

      {hasPermission(user.role, "risk.view") ? <BehaviorOperatingSummary /> : null}
      <div className="command-center-grid">
        <CommandEvidenceLedger events={data.recentEvents} online={online > 0} canInspect={hasPermission(user.role, "devices.view")} />

        <aside className="command-pivot-rail" aria-label="Command pivots">
          <div className="command-center-heading">
            <div>
              <span>Continue work</span>
              <h2>Investigation tools</h2>
            </div>
            <CircleGauge />
          </div>
          <nav>
            {pivots.filter(({ href }) => href !== "/behavior-intelligence" || hasPermission(user.role, "risk.view")).map(({ href, label, detail, icon: Icon }) => (
              <Link href={href} key={href}>
                <Icon />
                <span>
                  <strong>{label}</strong>
                  <small>{detail}</small>
                </span>
                <ArrowRight />
              </Link>
            ))}
          </nav>
          <div className="command-boundary">
            <Activity />
            <span>
              <strong>Operating boundary</strong>
              <small>
                Endpoint actions execute through the authenticated Native Agent. Identity actions stay with the
                authoritative provider.
              </small>
            </span>
          </div>
        </aside>
      </div>
    </PageContainer>
  );
}
