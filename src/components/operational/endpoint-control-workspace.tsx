"use client";
import { AlertTriangle, CircleDot, HardDrive, Laptop, Search, WifiOff } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { TruthBar } from "@/components/experience/security-truth";
import { EndpointActionRail } from "@/components/operational/endpoint-action-rail";
import { EndpointHeader } from "@/components/operational/endpoint-control-header";
import { EndpointControlPriorities } from "@/components/operational/endpoint-control-priorities";
import { EndpointControlDetails, EndpointDetailTabs } from "@/components/operational/endpoint-control-details";
import { EndpointFleetSummary } from "@/components/operational/endpoint-fleet-summary";
import type { EndpointSelection, WorkspaceTab } from "@/components/operational/endpoint-control-model";
import { relativeObserved } from "@/components/operational/endpoint-control-model";
import { StatusLabel } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatUtcDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { agentRemoteActionsAllowed } from "@/lib/agents/provider-profile";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { DirectoryUser, EndpointActivitySummary } from "@/types/user-management";

function formatObserved(value?: string) {
  if (!value) return "Not observed";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return formatUtcDateTime(date);
}
function agentTone(agent: ManagedAgentRecord) {
  if (agent.status === "healthy") return "success" as const;
  if (agent.status === "offline" || agent.status === "unenrolled") return "danger" as const;
  return "warning" as const;
}
function attributedUser(agent: ManagedAgentRecord, users: DirectoryUser[]) {
  const owner = agent.owner.trim().toLowerCase();
  const ownerMatch = users.find(
    (user) =>
      user.id.toLowerCase() === owner ||
      user.email.toLowerCase() === owner ||
      user.name.trim().toLowerCase() === owner ||
      user.id.toLowerCase() === `agent-owner:${owner.replace(/\s+/g, ".")}`,
  );
  return (
    ownerMatch ??
    users.find((user) => user.devices.some((device) => device.agentId === agent.id || device.id === agent.deviceId))
  );
}

function FleetRail({
  filtered,
  selection,
  query,
  setQuery,
  onSelect,
}: {
  filtered: EndpointSelection[];
  selection: EndpointSelection;
  query: string;
  setQuery: (value: string) => void;
  onSelect: (agentId: string) => void;
}) {
  return (
    <aside className="endpoint-fleet-rail rounded-2xl border border-border/70 bg-card/62 p-3 xl:sticky xl:top-[8.6rem] xl:h-[calc(100dvh-10rem)] xl:self-start">
      <div className="px-1 pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Endpoint fleet</p>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-9 pl-9 text-xs"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search endpoint, user, site…"
            value={query}
          />
        </div>
      </div>
      <div className="scrollbar-none max-h-[calc(100dvh-15rem)] space-y-1.5 overflow-y-auto pr-1">
        {filtered.map(({ agent, user }) => (
          <button
            className={cn(
              "endpoint-fleet-item w-full rounded-xl border border-transparent p-3 text-left transition hover:border-border hover:bg-accent/45",
              selection.agent.id === agent.id &&
                "border-primary/35 bg-primary/[0.065] shadow-[inset_3px_0_0_var(--primary)]",
            )}
            key={agent.id}
            onClick={() => onSelect(agent.id)}
            type="button"
          >
            <div className="flex items-start gap-2.5">
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border bg-background/50",
                  agent.status === "healthy" ? "border-success/20 text-success" : "border-warning/25 text-warning",
                )}
              >
                <Laptop className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="truncate text-xs">{agent.hostname}</strong>
                  <StatusLabel tone={agentTone(agent)}>{agent.status}</StatusLabel>
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {user?.email ?? agent.owner ?? agent.deviceId}
                </p>
                <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{agent.siteName}</span>
                  <span className="inline-flex items-center gap-1" suppressHydrationWarning>
                    {agent.status === "offline" ? (
                      <WifiOff className="size-3" />
                    ) : (
                      <CircleDot className="size-3 text-success" />
                    )}
                    {relativeObserved(agent.lastHeartbeatAt)}
                  </span>
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </aside>
  );
}
export function EndpointControlWorkspace({
  users,
  agents,
  observedAt,
  canCommand,
  initialAgentId,
  initialTab = "overview",
  endpointActivities,
}: {
  users: DirectoryUser[];
  agents: ManagedAgentRecord[];
  observedAt: string;
  canCommand: boolean;
  initialAgentId?: string;
  initialTab?: WorkspaceTab;
  endpointActivities: Record<string, EndpointActivitySummary>;
}) {
  const [query, setQuery] = useState("");
  const [selectedAgentId, setSelectedAgentId] = useState(
    agents.some((agent) => agent.id === initialAgentId) ? (initialAgentId ?? "") : (agents[0]?.id ?? ""),
  );
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const selections = useMemo<EndpointSelection[]>(
    () =>
      agents.map((agent) => ({
        agent,
        user: attributedUser(agent, users),
        activity: endpointActivities[agent.deviceId],
      })),
    [agents, endpointActivities, users],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return selections;
    return selections.filter(({ agent, user }) =>
      [agent.hostname, agent.os, agent.deviceId, agent.owner, agent.departmentName, agent.siteName, user?.name, user?.email]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [query, selections]);

  const selection = selections.find((item) => item.agent.id === selectedAgentId) ?? selections[0];
  function selectAgent(agentId: string) {
    setSelectedAgentId(agentId);
    setTab("overview");
  }
  return (
    <div className="endpoint-control-workspace mx-auto w-full max-w-[1760px] px-[var(--page-gutter)] pb-14 pt-5">
      <header className="endpoint-control-hero relative overflow-hidden border-y border-primary/18 bg-card/50 p-5 sm:p-6">
        <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone="success">Live endpoint provider</StatusLabel>
              <span className="text-xs text-muted-foreground">Verified endpoint telemetry and actions</span>
              <span className="text-xs text-muted-foreground">Observed {formatObserved(observedAt)}</span>
            </div>
            <p className="mt-4 text-xs font-semibold uppercase text-primary">Authenticated endpoint operations</p>
            <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">Endpoint Operational Twin</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Inspect one endpoint at a time, understand its user and activity context, then issue only actions the
              connected endpoint can verify and authorize.
            </p>
          </div>
          <EndpointFleetSummary agents={agents} users={users} />
        </div>
      </header>

      {selection ? (
        <TruthBar
          label="Selected endpoint truth"
          items={[
            { label: "Endpoint", value: selection.agent.hostname, state: "info" },
            {
              label: "Agent state",
              value: selection.agent.status,
              state:
                selection.agent.status === "healthy"
                  ? "verified"
                  : selection.agent.status === "offline"
                    ? "danger"
                    : "warning",
            },
            {
              label: "Telemetry",
              value: selection.agent.telemetryState.replaceAll("_", " "),
              state: selection.agent.telemetryState === "streaming" ? "verified" : "warning",
            },
            {
              label: "Policy",
              value: selection.agent.policyState,
              state: selection.agent.policyState === "acknowledged" ? "verified" : "warning",
            },
            {
              label: "Last observed",
              value: formatObserved(selection.agent.lastHeartbeatAt ?? observedAt),
              state: selection.agent.lastHeartbeatAt ? "info" : "unavailable",
            },
            {
              label: "Response",
              value: canCommand && agentRemoteActionsAllowed(selection.agent) && selection.agent.status !== "offline" ? "Preflight available" : "Blocked / read only",
              state: canCommand && agentRemoteActionsAllowed(selection.agent) && selection.agent.status !== "offline" ? "info" : "warning",
            },
          ]}
        />
      ) : null}

      <EndpointControlPriorities agents={agents} canCommand={canCommand} users={users} />

      {!selection ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border p-12 text-center">
          <HardDrive className="mx-auto size-6 text-muted-foreground" />
          <h2 className="mt-3 text-sm font-semibold">No managed endpoint is available</h2>
          <p className="mt-2 text-xs text-muted-foreground">
            Enroll a Native Agent to populate the endpoint command center.
          </p>
          <Link
            className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            href="/agents"
          >
            Open Agent Activation
          </Link>
        </div>
      ) : (
        <ElasticWorkspace
          ariaLabel="Endpoint fleet, operational twin, and response controls"
          className="endpoint-control-layout mt-4 gap-4"
          variant="queue-primary-context"
        >
          <FleetRail
            filtered={filtered}
            onSelect={selectAgent}
            query={query}
            selection={selection}
            setQuery={setQuery}
          />
          <main className="endpoint-control-canvas min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card/62">
            <EndpointHeader selection={selection} />
            <EndpointDetailTabs setTab={setTab} tab={tab} />
            <EndpointControlDetails selection={selection} tab={tab} />
          </main>
          <EndpointActionRail
            activity={selection.activity}
            agent={selection.agent}
            canCommand={canCommand && agentRemoteActionsAllowed(selection.agent) && selection.agent.status !== "offline"}
          />
        </ElasticWorkspace>
      )}

      <footer className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-card/35 px-4 py-3 text-xs text-muted-foreground">
        <AlertTriangle className="size-3.5 text-warning" />
        Actions are enabled only when the connected endpoint and your authorization can verify them. Content capture and
        arbitrary remote shell remain unavailable.
      </footer>
    </div>
  );
}
