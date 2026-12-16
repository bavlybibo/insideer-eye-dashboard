"use client";

import { ArrowRight, ShieldCheck, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { assignmentLabel, DeliveryFilters, DeliverySignals, inFocus, focusLabels, type DeliveryFocus } from "./delivery-focus";
import { useMemo, useState, type KeyboardEvent } from "react";

import { DataState } from "@/components/ui/data-state";
import { PageSurface } from "@/components/experience/surfaces";
import { TextMetadata } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  AgentHealthRing,
  AgentSectionHeading,
  AgentSensorConstellation,
  AgentStatusBadge,
} from "@/features/agents/components/agent-experience-primitives";
import {
  agentFleetCapabilityIds,
  summarizeReportedSensors,
} from "@/features/agents/components/agent-fleet-capabilities";
import { AgentFleetFilters } from "./agent-fleet-filters";
import { sortFleet, type FleetSort } from "@/features/agents/components/agent-fleet-sorting";
import type { AgentFleetStatus, AgentManagementWorkspaceData, ManagedAgent } from "@/types/agent-management";

const capabilityIds = agentFleetCapabilityIds;

export { AgentFleetHero } from "@/features/agents/components/agent-fleet-hero";

export function AgentFleetView({
  data,
  clusterFilter,
  onClearCluster,
}: {
  data: AgentManagementWorkspaceData;
  clusterFilter?: { id: string; label: string; agentIds: string[] };
  onClearCluster?: () => void;
}) {
  const requested = useSearchParams().get("focus") ?? "";
  const [focus, setFocus] = useState<DeliveryFocus>(Object.hasOwn(focusLabels, requested) ? requested as DeliveryFocus : "all");
  const freshness = data.summary.heartbeatFreshnessSeconds;
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<ManagedAgent["os"] | "all">("all");
  const [capability, setCapability] = useState("all");
  const [status, setStatus] = useState<AgentFleetStatus | "all">("all");
  const [sort, setSort] = useState<FleetSort>("attention");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(data.agents[0]?.id ?? "");

  const matches = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const clusterAgentIds = new Set(clusterFilter?.agentIds ?? []);
    const filtered = data.agents.filter((agent) => {
      const searchable =
        `${agent.hostname} ${agent.id} ${agent.deviceId} ${agent.department} ${agent.site} ${agent.owner}`.toLowerCase();
      return (
        (!clusterFilter || clusterAgentIds.has(agent.id)) &&
        (!normalizedQuery || searchable.includes(normalizedQuery)) &&
        (status === "all" || agent.status === status) &&
        (platform === "all" || agent.os === platform) &&
        (capability === "all" || agent.capabilities?.includes(capability) === true)
      );
    });
    return sortFleet(filtered, sort);
  }, [clusterFilter, data.agents, query, sort, status, platform, capability]);

  const rows = matches.filter((row) => inFocus(row, focus, freshness));
  const columns: DataTableColumn<ManagedAgent>[] = [
    {
      key: "agent",
      header: "Managed endpoint",
      priority: "primary",
      className: "min-w-[220px]",
      cell: (row) => (
        <div className="agent-table-identity flex items-start gap-2.5">
          <span
            className="agent-table-status-dot mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground"
            data-status={row.status}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <Link
              className="font-semibold text-foreground hover:text-primary"
              href={`/agents/${encodeURIComponent(row.id)}`}
            >
              {row.hostname}
            </Link>
            <TextMetadata className="mt-1 block capitalize">{row.os} · v{row.version}</TextMetadata>
          </div>
        </div>
      ),
    },
    {
      key: "health",
      header: "Trust and health",
      cell: (row) => (
        <div className="flex items-center gap-3">
          <AgentHealthRing value={row.healthScore} size="small" />
          <div>
            <AgentStatusBadge status={row.status} />
            <TextMetadata className="mt-1 block">Local integrity {row.integrityState ?? "unknown"}</TextMetadata>
          </div>
        </div>
      ),
    },
    {
      key: "operations",
      header: "Operational signals",
      className: "min-w-[220px]",
      cell: (row) => <DeliverySignals row={row} freshness={freshness} />,
    },
    {
      key: "sensors",
      header: "Sensors",
      cell: (row) => (
        <div className="agent-mini-sensors flex gap-1.5" aria-label="Sensor states">
          {capabilityIds.map((id) => {
            const sensor = row.sensorStates?.find((item) => item.id === id);
            return (
              <span
                key={id}
                data-state={sensor?.state ?? "unknown"}
                title={`${id.replaceAll("_", " ")}: ${sensor?.state ?? "not reported"}`}
              />
            );
          })}
        </div>
      ),
    },
    {
      key: "capabilities",
      header: "Capability coverage",
      cell: (row) => {
        const coverage = summarizeReportedSensors(row);
        return (
          <div>
            <StatusLabel tone={coverage.needsAttention ? "warning" : "neutral"}>
              {coverage.supported
                ? `${coverage.active}/${coverage.supported} reported active`
                : "No supported sensor report"}
            </StatusLabel>
            <TextMetadata className="mt-1 block">
              {coverage.unsupported} unsupported · {coverage.unknown} not reported
            </TextMetadata>
            <TextMetadata className="mt-1 block">
              Commands {coverage.commandsAdvertised ? "advertised; authorization required" : "not advertised"}
            </TextMetadata>
          </div>
        );
      },
    },
    {
      key: "assignment",
      header: "Assignment",
      cell: (row) => (
        <div>
          <p className="font-medium">{row.department}</p>
          <TextMetadata className="mt-1 block">
            {row.site} · {assignmentLabel(row.owner)}
          </TextMetadata>
          <TextMetadata className="mt-1 block">{row.architecture}</TextMetadata>
        </div>
      ),
    },
  ];

  function moveSelection(event: KeyboardEvent<HTMLElement>) {
    if (!rows.length || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const target = event.target as HTMLElement;
    if (target.matches("input, textarea, select, button, a, [contenteditable='true']")) return;
    event.preventDefault();
    const current = Math.max(
      0,
      rows.findIndex((row) => row.id === selectedId),
    );
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? rows.length - 1
          : event.key === "ArrowDown"
            ? Math.min(rows.length - 1, current + 1)
            : Math.max(0, current - 1);
    const id = rows[next]?.id ?? "";
    setSelectedId(id);
    setExpanded(id);
  }

  return (
    <PageSurface
      id="agent-fleet-matrix"
      className="agent-fleet-surface scroll-mt-4"
      onKeyDown={moveSelection}
      tabIndex={0}
    >
      <div className="agent-fleet-toolbar ie-divider-bottom p-5 sm:p-6">
        <AgentSectionHeading
          eyebrow="Fleet"
          title="Endpoints"
          description="Select an endpoint to inspect its providers, evidence and authorized operations."
          action={
            clusterFilter ? (
              <Button onClick={onClearCluster} size="sm" variant="outline" title="Clear failure cluster filter">
                <X /> {rows.length} in {clusterFilter.label}
              </Button>
            ) : (
              <span>{rows.length} visible</span>
            )
          }
        />
        <DeliveryFilters rows={matches} focus={focus} freshness={freshness} choose={setFocus} />
        <AgentFleetFilters
          query={query}
          setQuery={setQuery}
          platform={platform}
          setPlatform={setPlatform}
          capability={capability}
          setCapability={setCapability}
          status={status}
          setStatus={setStatus}
          sort={sort}
          setSort={setSort}
        />
      </div>
      {rows.length ? (
        <div className="agent-fleet-matrix-scroll">
          <DataTable
            rows={rows}
            columns={columns}
            getRowKey={(row) => row.id}
            ariaLabel="Managed Agent fleet"
            showFieldbar={false}
            expandedRowKey={expanded}
            onExpandedRowChange={setExpanded}
            onRowClick={(row) => {
              setSelectedId(row.id);
              setExpanded(row.id);
            }}
            rowAriaSelected={(row) => row.id === selectedId}
            rowClassName={(row) => (row.id === selectedId ? "is-selected" : undefined)}
            renderExpandedRow={(row) => (
              <div className="agent-expanded-row grid items-center gap-5 lg:grid-cols-[minmax(14rem,.45fr)_minmax(0,1fr)_auto]">
                <AgentSensorConstellation
                  sensors={row.sensorStates ?? []}
                  centerLabel={row.healthScore.toString()}
                  centerDetail="health"
                  compact
                />
                <div className="agent-expanded-row-copy min-w-0">
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div>
                      <span>Heartbeat</span>
                      <strong>{row.lastHeartbeatAt ?? "Not received"}</strong>
                    </div>
                    <div>
                      <span>Policy</span>
                      <strong>{row.policyName ?? row.policyId ?? "Unassigned"}</strong>
                    </div>
                    <div>
                      <span>Queue</span>
                      <strong>{row.queuedTelemetryEvents} events</strong>
                    </div>
                    <div>
                      <span>Integrity</span>
                      <strong>{row.integrityState ?? "Unknown"}</strong>
                    </div>
                  </div>
                  {row.lastError ? (
                    <p className="agent-expanded-error mt-4 flex items-center gap-2 text-sm text-warning">
                      <TriangleAlert /> {row.lastError}
                    </p>
                  ) : (
                    <p className="agent-expanded-ok mt-4 flex items-center gap-2 text-sm text-success">
                      <ShieldCheck /> No endpoint error is currently reported.
                    </p>
                  )}
                </div>
                <div className="agent-expanded-pivots">
                  <Button asChild variant="outline">
                    <Link href={`/agents/${encodeURIComponent(row.id)}?origin=${encodeURIComponent("/agents")}`}>
                      Investigate endpoint <ArrowRight />
                    </Link>
                  </Button>
                  <Button asChild variant="ghost">
                    <Link
                      href={`/endpoint-control?agent=${encodeURIComponent(row.id)}&origin=${encodeURIComponent(`/agents/${row.id}`)}`}
                    >
                      Open endpoint operations
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          />
        </div>
      ) : (
        <div className="p-5">
          <DataState
            compact
            state={data.agents.length ? "no-results" : "not-collected"}
            title={data.agents.length ? "No Agents match these filters" : "No enrolled Agents"}
            description={
              data.agents.length
                ? "Change the platform, capability, status or search filter to see retained endpoints."
                : "Enroll a dedicated Windows or Linux endpoint to observe heartbeat, supported sensors and policy state."
            }
          />
          {data.agents.length ? (
            <Button
              className="mt-3"
              size="sm"
              variant="outline"
              onClick={() => {
                setFocus("all");
                setQuery("");
                setStatus("all");
                setPlatform("all");
                setCapability("all");
                onClearCluster?.();
              }}
            >
              Reset filters
            </Button>
          ) : null}
        </div>
      )}
    </PageSurface>
  );
}

const enrollmentSteps = ["Contract", "Deployment", "Heartbeat", "Connected"] as const;
