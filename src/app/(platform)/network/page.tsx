import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CircleDot, Globe2, Network, RadioTower } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { filterNetworkObservations } from "@/features/network-live/investigation";
import { ProcessDestinationField } from "@/features/soc/process-destination-field";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveNetwork } from "@/services/operational-views.service";
import { getUserManagementData } from "@/services/user.service";

export const dynamic = "force-dynamic";

export default async function NetworkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = await searchParams;
  const value = (key: string) => (typeof parameters[key] === "string" ? parameters[key].slice(0, 200) : "");
  const filters = {
    query: value("q"),
    protocol: ["tcp", "udp"].includes(value("protocol")) ? value("protocol") : "",
    scope: ["public", "private", "loopback", "unknown"].includes(value("scope")) ? value("scope") : "",
    reviewOnly: value("review") === "1",
  };
  const user = await requirePagePermission("network.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "network.view")) redirect("/unauthorized");
  const [source, directory] = await Promise.all([getLiveNetwork(user), getUserManagementData(user)]);
  const data = { ...source, paths: filterNetworkObservations(source.paths, filters) };
  const hasFilters = Boolean(filters.query || filters.protocol || filters.scope || filters.reviewOnly);
  const identityByEndpointKey = new Map<string, (typeof directory.users)[number]>();
  for (const person of directory.users) {
    for (const endpointKey of person.identityContext?.endpointUserKeys ?? [])
      identityByEndpointKey.set(endpointKey, person);
    if (person.identityContext?.authority === "endpoint_only") identityByEndpointKey.set(person.id, person);
  }
  const connections = data.paths.filter((path) => path.state === "connection");
  const listeners = data.paths.filter((path) => path.state === "listener");
  const processSurface = [...new Set(data.paths.map((path) => path.processName))].slice(0, 10);
  const connectionGroups = [
    {
      label: "Needs review",
      count: connections.filter((path) => path.approved === false || ["high", "critical"].includes(path.severity))
        .length,
    },
    {
      label: "Public / outbound",
      count: connections.filter((path) => path.addressScope === "public" && path.direction !== "inbound").length,
    },
    { label: "Private / internal", count: connections.filter((path) => path.addressScope !== "public").length },
    {
      label: "TCP / UDP",
      count: connections.filter((path) => path.protocol?.toLowerCase() === "tcp").length,
      detail: `${connections.filter((path) => path.protocol?.toLowerCase() === "udp").length} UDP`,
    },
  ];

  return (
    <PageContainer className="network-investigation pb-14">
      <section className="rounded-2xl border border-border/70 bg-card/62 p-6 sm:p-7">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <StatusLabel tone="success">Metadata only</StatusLabel>
              <span className="text-xs text-muted-foreground">
                Observed {new Date(data.generatedAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Network investigation</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Network</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Process-to-socket attribution for TCP/UDP connections and listeners. No packet payloads, browser URLs,
              credentials or message contents are captured.
            </p>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Connections", data.summary.connections, Network],
              ["Listeners", data.summary.listeners, RadioTower],
              ["Public", data.summary.publicDestinations, Globe2],
              ["Review", data.summary.unapproved + data.summary.elevated, AlertTriangle],
            ].map(([label, value, Icon]) => {
              const M = Icon as typeof Network;
              return (
                <div className="rounded-xl border border-border/60 bg-background/30 p-3" key={String(label)}>
                  <M className="size-3.5 text-primary" />
                  <span className="mt-2 block text-xs text-muted-foreground">{String(label)}</span>
                  <strong className="mt-1 block text-lg">{String(value)}</strong>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <form
        className="network-investigation-filters"
        method="get"
        action="/network"
        aria-label="Filter authorized network evidence"
      >
        <label>
          <span>Process, endpoint, user or destination</span>
          <input name="q" type="search" defaultValue={filters.query} placeholder="Search retained observations…" />
        </label>
        <label>
          <span>Protocol</span>
          <select name="protocol" defaultValue={filters.protocol}>
            <option value="">All protocols</option>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
          </select>
        </label>
        <label>
          <span>Destination scope</span>
          <select name="scope" defaultValue={filters.scope}>
            <option value="">All scopes</option>
            <option value="public">Public</option>
            <option value="private">Private</option>
            <option value="loopback">Loopback</option>
            <option value="unknown">Unknown</option>
          </select>
        </label>
        <label className="network-review-filter">
          <input type="checkbox" name="review" value="1" defaultChecked={filters.reviewOnly} />
          <span>Needs review</span>
        </label>
        <button className="analyst-secondary-button" type="submit">
          Apply filters
        </button>
        <Link href="/network">Reset</Link>
        <p role="status">
          {data.paths.length} of {source.paths.length} retained observations · scope totals above · latest bounded
          source window
        </p>
      </form>
      {data.paths.length ? <ProcessDestinationField paths={data.paths} /> : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
          <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Connection fabric
              </p>
              <h2 className="mt-1 text-sm font-semibold">Retained process-to-destination observations</h2>
            </div>
            <span className="text-xs text-muted-foreground">{connections.length} retained</span>
          </div>
          <div className="network-connection-groups" aria-label="Bounded connection groups">
            {connectionGroups.map((group) => (
              <span key={group.label}>
                <small>{group.label}</small>
                <strong>{group.count}</strong>
                {group.detail ? <em>{group.detail}</em> : null}
              </span>
            ))}
          </div>
          <div className="network-path-ledger divide-y divide-border/45">
            {connections.slice(0, 160).map((path) => (
              <article
                className="grid gap-3 px-5 py-3.5 md:grid-cols-[minmax(10rem,1.4fr)_minmax(9rem,1fr)_8rem_7rem] md:items-center"
                key={path.id}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary">
                      {path.direction === "inbound" ? (
                        <ArrowDownToLine className="size-3.5" />
                      ) : (
                        <ArrowUpFromLine className="size-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <strong className="block truncate text-xs">
                        {path.destination}
                        {path.remotePort ? `:${path.remotePort}` : ""}
                      </strong>
                      <span className="text-xs text-muted-foreground">
                        {path.protocol ?? "TCP"} · {path.addressScope ?? "unknown scope"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="min-w-0">
                  <strong className="block truncate text-xs">{path.processName}</strong>
                  <span className="text-xs text-muted-foreground">
                    {path.pid ? `PID ${path.pid} · ` : ""}
                    {path.hostname ?? path.deviceId ?? "Unknown endpoint"}
                  </span>
                  {path.userId
                    ? (() => {
                        const person = identityByEndpointKey.get(path.userId);
                        return person ? (
                          <Link
                            className="mt-1 block truncate text-xs font-medium text-primary hover:underline"
                            href={`/users/${encodeURIComponent(person.id)}`}
                          >
                            {person.name} ·{" "}
                            {person.identityContext?.authority === "iam" ? "IAM linked" : "Endpoint observed"}
                          </Link>
                        ) : (
                          <span className="mt-1 block truncate text-xs text-warning">
                            Endpoint identity: {path.userId}
                          </span>
                        );
                      })()
                    : null}
                </div>
                <div>
                  <StatusLabel
                    tone={path.approved === false ? "warning" : path.approved === true ? "success" : "neutral"}
                  >
                    {path.approved === false ? "not approved" : path.approved === true ? "approved" : "unknown"}
                  </StatusLabel>
                </div>
                <div className="text-right">
                  <StatusLabel
                    tone={
                      path.severity === "critical"
                        ? "danger"
                        : path.severity === "high" || path.severity === "medium"
                          ? "warning"
                          : "info"
                    }
                  >
                    {path.severity}
                  </StatusLabel>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {new Date(path.observedAt).toLocaleTimeString()}
                  </span>
                </div>
                <details className="network-observation-evidence md:col-span-4">
                  <summary>Observation evidence</summary>
                  <dl>
                    <div>
                      <dt>Event reference</dt>
                      <dd>{path.id}</dd>
                    </div>
                    <div>
                      <dt>Observed at</dt>
                      <dd>{path.observedAt}</dd>
                    </div>
                    <div>
                      <dt>Endpoint</dt>
                      <dd>
                        {path.deviceId ? (
                          <Link href={`/devices/${encodeURIComponent(path.deviceId)}`}>
                            {path.hostname ?? path.deviceId}
                          </Link>
                        ) : (
                          "Attribution unavailable"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Local socket</dt>
                      <dd>
                        {path.localIp ?? "Unknown"}:{path.localPort ?? "Unknown"}
                      </dd>
                    </div>
                  </dl>
                </details>
              </article>
            ))}
            {!connections.length ? (
              <DataState
                state={hasFilters ? "no-results" : "not-collected"}
                title={hasFilters ? "No connections match these filters" : "Network connection data not collected"}
                description={
                  hasFilters
                    ? "Adjust filters to inspect retained observations. This does not establish absence of activity."
                    : "No network connection telemetry has been received in the current scope."
                }
              />
            ) : null}
          </div>
        </section>

        <aside className="space-y-4 xl:sticky xl:top-[8.6rem] xl:self-start">
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <div className="flex items-center gap-2">
              <RadioTower className="size-4 text-primary" />
              <h2 className="text-sm font-semibold">Listening surface</h2>
            </div>
            <div className="mt-3 space-y-2">
              {listeners.slice(0, 12).map((path) => (
                <div className="rounded-lg border border-border/50 bg-background/25 p-2.5" key={path.id}>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate text-xs">{path.processName}</strong>
                    <CircleDot className="size-3 text-success" />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {path.destination} · {path.protocol ?? "TCP"}
                  </p>
                </div>
              ))}
              {!listeners.length ? (
                <DataState
                  compact
                  state={hasFilters ? "no-results" : "not-collected"}
                  title="No retained listener observations"
                  description={
                    hasFilters
                      ? "No listeners match this investigation filter."
                      : "Listener coverage is not established by an empty observation window."
                  }
                />
              ) : null}
            </div>
          </section>
          <section className="rounded-2xl border border-border/70 bg-card/58 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Process surface</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {processSurface.map((process) => (
                <span className="rounded-md border border-border/55 bg-background/30 px-2 py-1 text-xs" key={process}>
                  {process}
                </span>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border border-primary/18 bg-primary/[0.035] p-4">
            <strong className="text-xs">What is not here</strong>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              The Agent observes socket metadata only. This page does not inspect packet payloads, DNS content, browser
              history or TLS session contents.
            </p>
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}
