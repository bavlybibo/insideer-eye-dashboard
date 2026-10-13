import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CircleDot, Globe2, Network, RadioTower } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { ProcessDestinationField } from "@/features/soc/process-destination-field";
import { hasPermission } from "@/config/rbac";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLiveNetwork } from "@/services/operational-views.service";
import { getUserManagementData } from "@/services/user.service";

export const dynamic = "force-dynamic";

export default async function NetworkPage() {
  const user = await requirePagePermission("network.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "network.view")) redirect("/unauthorized");
  const [data, directory] = await Promise.all([getLiveNetwork(user), getUserManagementData(user)]);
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
    <PageContainer className="pb-14">
      <section className="rounded-2xl border border-border/70 bg-card/62 p-6 sm:p-7">
        <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <StatusLabel tone="success">Metadata only</StatusLabel>
              <span className="text-xs text-muted-foreground">
                Observed {new Date(data.generatedAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Network exposure plane
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-[-0.045em]">Network</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Process-to-socket attribution for TCP/UDP connections and listeners. No packet payloads, browser URLs,
              credentials or message contents are captured.
            </p>
          </div>
          <div className="grid min-w-[330px] grid-cols-2 gap-2 sm:grid-cols-4">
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

      {data.paths.length ? <ProcessDestinationField paths={data.paths} /> : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
          <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Connection fabric
              </p>
              <h2 className="mt-1 text-sm font-semibold">Live attributed paths</h2>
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
              </article>
            ))}
            {!connections.length ? (
              <DataState
                state="not-collected"
                title="Network connection data not collected"
                description="No network connection telemetry has been received in the current scope."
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
                  state="observed-zero"
                  title="0 listening sockets"
                  description="The network source is available and returned zero listener observations."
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
