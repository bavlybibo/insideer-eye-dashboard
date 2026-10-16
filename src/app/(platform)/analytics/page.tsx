import { Activity, AppWindow, Clipboard, FileClock, Network, ShieldAlert, Usb } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { WorkspaceSectionHeader } from "@/components/experience/workspace-polish";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { eventDetail, eventTitle, isExplicitDetectionEvent } from "@/services/endpoint-intelligence.shared";
import { getEndpointSnapshot } from "@/services/endpoint-intelligence.service";
import { buildLiveApplications, buildLiveNetwork } from "@/services/operational-views.service";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const user = await requirePagePermission("analytics.view");
  if (!user) redirect("/login");

  const snapshot = await getEndpointSnapshot(user, 3_000);
  const applications = buildLiveApplications(snapshot);
  const network = buildLiveNetwork(snapshot);
  const explicitAlerts = snapshot.events.filter((event) => isExplicitDetectionEvent(event));
  const connected = snapshot.agents.filter((agent) => agent.status !== "offline").length;
  const offline = snapshot.agents.length - connected;
  const categories = [
    {
      label: "Process",
      count: snapshot.events.filter(
        (event) => event.eventType.startsWith("process_") || event.eventType === "foreground_application_changed",
      ).length,
      icon: AppWindow,
    },
    {
      label: "Network observations",
      count: snapshot.events.filter(
        (event) => event.eventType === "network_connection" || event.eventType === "network_listener",
      ).length,
      icon: Network,
    },
    {
      label: "File",
      count: snapshot.events.filter(
        (event) => event.eventType.startsWith("file_") || event.eventType === "bulk_directory_copy",
      ).length,
      icon: FileClock,
    },
    { label: "USB", count: snapshot.events.filter((event) => event.eventType.startsWith("usb_")).length, icon: Usb },
    {
      label: "Clipboard",
      count: snapshot.events.filter((event) => event.eventType === "clipboard_activity").length,
      icon: Clipboard,
    },
  ];
  const maxCategory = Math.max(1, ...categories.map((item) => item.count));
  const severe = explicitAlerts.filter((event) => event.severity === "high" || event.severity === "critical").length;
  const latestSignals = snapshot.events.slice(0, 100);
  const degradedAgents = snapshot.agents.filter(
    (agent) => agent.telemetryState !== "streaming" || agent.status === "offline",
  ).length;
  const evidenceFlow = Array.from({ length: 8 }, (_, index) => {
    const end = Date.now() - (7 - index) * 60 * 60 * 1000;
    const start = end - 60 * 60 * 1000;
    return {
      label: new Date(end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      evidence: snapshot.events.filter((event) => {
        const time = new Date(event.occurredAt).getTime();
        return time > start && time <= end;
      }).length,
      detections: explicitAlerts.filter((event) => {
        const time = new Date(event.occurredAt).getTime();
        return time > start && time <= end;
      }).length,
    };
  });
  const maxFlow = Math.max(1, ...evidenceFlow.map((item) => item.evidence));

  return (
    <PageContainer className="pb-14">
      <header className="rounded-2xl border border-border/70 bg-card/62 p-5 sm:p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone="success">Provider-observed</StatusLabel>
              <span className="text-xs text-muted-foreground">
                Refreshed {new Date(snapshot.observedAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              SOC · Evidence analytics
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.04em]">Analytics</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Understand the current mix of endpoint evidence, spot severe detections, and pivot directly into the
              workspace where investigation or response happens.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              href="/alerts"
            >
              Open detections
            </Link>
            <Link
              className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-accent"
              href="/endpoint-control"
            >
              Endpoint control
            </Link>
          </div>
        </div>
      </header>

      <section className="evidence-observatory" aria-labelledby="evidence-observatory-title">
        <header>
          <div>
            <span>Visibility health</span>
            <h2 id="evidence-observatory-title">Evidence Observatory</h2>
            <p>Where collection is flowing, degrading, or absent in the retained window.</p>
          </div>
          <StatusLabel tone={degradedAgents ? "warning" : "success"}>
            {degradedAgents ? `${degradedAgents} degraded endpoint(s)` : "Observed sources healthy"}
          </StatusLabel>
        </header>
        <div className="evidence-observatory-grid">
          <div className="evidence-flow-panel">
            <div className="observatory-title">
              <strong>Eight-hour evidence flow</strong>
              <span>Evidence / detections</span>
            </div>
            <div
              className="evidence-flow-chart"
              role="img"
              aria-label="Evidence and detection volume for the last eight hours"
            >
              {evidenceFlow.map((bucket) => (
                <div key={bucket.label}>
                  <div>
                    <span
                      style={{
                        height: `${Math.max(bucket.evidence ? 6 : 0, Math.round((bucket.evidence / maxFlow) * 100))}%`,
                      }}
                    />
                    <i
                      style={{
                        height: `${Math.max(bucket.detections ? 6 : 0, Math.round((bucket.detections / maxFlow) * 100))}%`,
                      }}
                    />
                  </div>
                  <small>{bucket.label}</small>
                </div>
              ))}
            </div>
          </div>
          <div className="evidence-conversion-panel">
            <div className="observatory-title">
              <strong>Evidence to detection</strong>
              <span>Retained window</span>
            </div>
            <dl>
              <div>
                <dt>Evidence events</dt>
                <dd>{snapshot.events.length}</dd>
              </div>
              <div>
                <dt>Explicit detections</dt>
                <dd>{explicitAlerts.length}</dd>
              </div>
              <div>
                <dt>High / critical detections</dt>
                <dd>{severe}</dd>
              </div>
              <div>
                <dt>Offline endpoints</dt>
                <dd>{offline}</dd>
              </div>
              <div>
                <dt>Conversion</dt>
                <dd>
                  {snapshot.events.length
                    ? `${((explicitAlerts.length / snapshot.events.length) * 100).toFixed(1)}%`
                    : "Not observed"}
                </dd>
              </div>
            </dl>
          </div>
          <div className="evidence-gap-panel">
            <div className="observatory-title">
              <strong>Collection gaps</strong>
              <span>Not zero claims</span>
            </div>
            {categories.map((item) => (
              <div key={item.label}>
                <span>{item.label}</span>
                <StatusLabel tone={item.count ? "success" : "neutral"}>
                  {item.count ? `${item.count} observed` : "Not observed"}
                </StatusLabel>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-[20rem_minmax(0,1fr)_19rem]">
        <section className="rounded-2xl border border-border/70 bg-card/58 p-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <WorkspaceSectionHeader
            eyebrow="Coverage"
            title="Signal composition"
            description="Relative volume in the current retained window."
          />
          <div className="mt-4 space-y-4">
            {categories.map(({ label, count, icon: Icon }) => (
              <div key={label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Icon className="size-3" />
                    {label}
                  </span>
                  <strong>{count}</strong>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${Math.max(count ? 4 : 0, Math.round((count / maxCategory) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-border/55 bg-background/25 p-3">
            <span className="text-xs text-muted-foreground">Application inventory</span>
            <strong className="mt-1 block text-xl">{applications.summary.total}</strong>
            <p className="mt-1 text-xs text-muted-foreground">
              {applications.summary.running} running · {applications.summary.signed} valid signatures ·{" "}
              {applications.summary.foreground} foreground-observed
            </p>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
          <div className="border-b border-border/60 px-5 py-4">
            <WorkspaceSectionHeader
              eyebrow="Evidence stream"
              title="Latest endpoint observations"
              description="100 newest retained signals, ordered by observation time."
              trailing={<Activity className="size-4 text-primary" />}
            />
          </div>
          <div className="analytics-evidence-stream">
            {latestSignals.map((event, index) => (
              <article
                className="relative grid gap-3 border-b border-border/45 px-5 py-3.5 last:border-0 sm:grid-cols-[7rem_minmax(0,1fr)_8rem]"
                key={event.eventId}
              >
                <div className="relative flex gap-2.5">
                  <span
                    className={`relative z-10 mt-1 size-3 rounded-full ${event.severity === "critical" ? "bg-danger" : event.severity === "high" || event.severity === "medium" ? "bg-warning" : "bg-primary"}`}
                  />
                  {index < latestSignals.length - 1 ? (
                    <span className="absolute left-[5px] top-4 h-[calc(100%+1.9rem)] w-px bg-border/55" />
                  ) : null}
                  <span className="text-xs leading-4 text-muted-foreground">
                    {new Date(event.occurredAt).toLocaleTimeString()}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-xs">{eventTitle(event)}</strong>
                    <StatusLabel tone={isExplicitDetectionEvent(event) ? "warning" : "neutral"}>
                      {event.truthState.replaceAll("_", " ")}
                    </StatusLabel>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-4 text-muted-foreground">{eventDetail(event)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {event.userId ?? "No user attribution"} · {event.deviceId ?? "No device attribution"}
                  </p>
                </div>
                <div className="text-right">
                  <StatusLabel
                    tone={
                      event.severity === "critical"
                        ? "danger"
                        : event.severity === "high" || event.severity === "medium"
                          ? "warning"
                          : "info"
                    }
                  >
                    {event.severity}
                  </StatusLabel>
                </div>
              </article>
            ))}
            {!latestSignals.length ? (
              <DataState
                state="not-collected"
                title="Endpoint evidence not collected"
                description="No endpoint evidence is available for analysis in the current scope."
              />
            ) : null}
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <WorkspaceSectionHeader eyebrow="Pivots" title="Continue investigation" />
            <div className="mt-3 grid gap-2">
              <Link
                className="rounded-xl border border-border/60 bg-background/25 px-3 py-2.5 text-xs font-semibold hover:border-primary/35 hover:bg-accent/25"
                href="/alerts"
              >
                <ShieldAlert className="mr-2 inline size-3.5 text-primary" />
                Detection queue
              </Link>
              <Link
                className="rounded-xl border border-border/60 bg-background/25 px-3 py-2.5 text-xs font-semibold hover:border-primary/35 hover:bg-accent/25"
                href="/endpoint-control"
              >
                <AppWindow className="mr-2 inline size-3.5 text-primary" />
                Endpoint context
              </Link>
              <Link
                className="rounded-xl border border-border/60 bg-background/25 px-3 py-2.5 text-xs font-semibold hover:border-primary/35 hover:bg-accent/25"
                href="/network"
              >
                <Network className="mr-2 inline size-3.5 text-primary" />
                Network evidence
              </Link>
            </div>
          </section>
          <section className="rounded-2xl border border-primary/18 bg-primary/[0.035] p-4">
            <strong className="text-xs">Deterministic analysis only</strong>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Counts and labels describe retained observations. Investigation decisions remain tied to the underlying
              events and entities.
            </p>
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}
