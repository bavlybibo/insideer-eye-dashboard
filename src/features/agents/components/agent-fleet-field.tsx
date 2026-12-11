import { AlertTriangle, Boxes, RadioTower, ShieldCheck } from "lucide-react";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import type { AgentCapabilityId, AgentSensorState } from "@/types/agent-control-plane";
import type { AgentManagementWorkspaceData, ManagedAgent } from "@/types/agent-management";

export type AgentFailureCluster = {
  id: string;
  label: string;
  detail: string;
  count: number;
  tone: "danger" | "warning" | "info";
  agentIds: string[];
};

const degradedSensors = new Set<AgentSensorState>(["degraded", "error"]);

function grouped<T extends string>(items: ManagedAgent[], value: (agent: ManagedAgent) => T | undefined) {
  const groups = new Map<T, ManagedAgent[]>();
  items.forEach((agent) => {
    const key = value(agent);
    if (key) groups.set(key, [...(groups.get(key) ?? []), agent]);
  });
  return groups;
}

export function buildAgentFailureClusters(agents: ManagedAgent[]): AgentFailureCluster[] {
  const clusters: AgentFailureCluster[] = [];
  const add = (cluster: AgentFailureCluster) => {
    if (cluster.count >= 2) clusters.push(cluster);
  };

  grouped(agents, (agent) =>
    ["offline", "attention", "outdated"].includes(agent.status) ? agent.status : undefined,
  ).forEach((rows, status) =>
    add({
      id: `status:${status}`,
      label: `${status} Agents`,
      detail: "Shared calculated fleet state",
      count: rows.length,
      tone: status === "offline" ? "danger" : "warning",
      agentIds: rows.map((agent) => agent.id),
    }),
  );
  grouped(agents, (agent) => (agent.version !== agent.latestVersion ? agent.version : undefined)).forEach(
    (rows, version) =>
      add({
        id: `version:${version}`,
        label: `Version ${version}`,
        detail: "Shared version drift",
        count: rows.length,
        tone: "warning",
        agentIds: rows.map((agent) => agent.id),
      }),
  );
  grouped(agents, (agent) => (agent.policyState !== "acknowledged" ? agent.policyState : undefined)).forEach(
    (rows, state) =>
      add({
        id: `policy:${state}`,
        label: `Policy ${state}`,
        detail: "Shared policy acknowledgement state",
        count: rows.length,
        tone: state === "failed" ? "danger" : "warning",
        agentIds: rows.map((agent) => agent.id),
      }),
  );
  grouped(agents, (agent) => (agent.telemetryState !== "streaming" ? agent.telemetryState : undefined)).forEach(
    (rows, state) =>
      add({
        id: `telemetry:${state}`,
        label: `Telemetry ${state.replaceAll("_", " ")}`,
        detail: "Shared telemetry delivery state",
        count: rows.length,
        tone: state === "disabled" ? "danger" : "warning",
        agentIds: rows.map((agent) => agent.id),
      }),
  );

  const sensorGroups = new Map<AgentCapabilityId, string[]>();
  agents.forEach((agent) =>
    agent.sensorStates?.forEach((sensor) => {
      if (degradedSensors.has(sensor.state)) {
        sensorGroups.set(sensor.id, [...(sensorGroups.get(sensor.id) ?? []), agent.id]);
      }
    }),
  );
  sensorGroups.forEach((agentIds, sensor) =>
    add({
      id: `sensor:${sensor}`,
      label: `${sensor.replaceAll("_", " ")} sensor`,
      detail: "Shared degraded or error sensor state",
      count: agentIds.length,
      tone: "danger",
      agentIds,
    }),
  );

  return clusters.sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
}

export function AgentFleetField({
  data,
  canManage,
  selectedClusterId,
  onSelectCluster,
}: {
  data: AgentManagementWorkspaceData;
  canManage: boolean;
  selectedClusterId?: string;
  onSelectCluster?: (cluster: AgentFailureCluster) => void;
}) {
  const clusters = buildAgentFailureClusters(data.agents);
  const capabilityGapAgents = data.agents.filter((agent) => !agent.capabilities?.includes("safe_commands")).length;
  const staleAgents = data.agents.filter(
    (agent) =>
      agent.heartbeatAgeSeconds === undefined || agent.heartbeatAgeSeconds > data.summary.heartbeatFreshnessSeconds,
  ).length;
  const urgent = clusters.find((cluster) => cluster.tone === "danger") ?? clusters[0];

  return (
    <section className="agent-fleet-field" aria-labelledby="agent-fleet-field-title">
      <TruthBar
        label="Fleet operational truth"
        items={[
          {
            label: "Provider",
            value: data.providerLabel,
            state: data.externalServiceConnected ? "verified" : "warning",
          },
          {
            label: "Fleet health",
            value: `${data.summary.healthy}/${data.summary.installed} healthy`,
            state: data.summary.offline ? "danger" : data.summary.attention ? "warning" : "verified",
          },
          { label: "Stale heartbeat", value: staleAgents, state: staleAgents ? "warning" : "verified" },
          {
            label: "Current telemetry delivery",
            value: `${data.summary.telemetryCoveragePercent}%`,
            state: data.summary.telemetryCoveragePercent >= 90 ? "verified" : "warning",
          },
          { label: "Response gaps", value: capabilityGapAgents, state: capabilityGapAgents ? "warning" : "verified" },
          {
            label: "Authority",
            value: canManage ? "Governed" : "View only",
            state: canManage ? "info" : "unavailable",
          },
        ]}
      />
      <DecisionStrip
        label="Fleet decision"
        title={
          urgent
            ? `${urgent.count} Agents share ${urgent.label.toLowerCase()}`
            : "No repeated fleet failure dimension is represented"
        }
        description={
          urgent?.detail ??
          "Calculated health, sensor truth, policy acknowledgement, telemetry, and capability support remain separate dimensions."
        }
        tone={urgent?.tone === "danger" ? "danger" : urgent ? "warning" : "verified"}
      />
      <div className="agent-failure-clusters">
        <header>
          <span>
            <Boxes />
            <strong id="agent-fleet-field-title">Deterministic failure clusters</strong>
          </span>
          <StatusLabel tone={clusters.length ? "warning" : "success"}>{clusters.length} clusters</StatusLabel>
        </header>
        {clusters.length ? (
          <div>
            {clusters.map((cluster) => (
              <button
                key={cluster.id}
                type="button"
                data-tone={cluster.tone}
                aria-pressed={selectedClusterId === cluster.id}
                onClick={() => onSelectCluster?.(cluster)}
              >
                {cluster.tone === "danger" ? (
                  <AlertTriangle />
                ) : cluster.tone === "warning" ? (
                  <RadioTower />
                ) : (
                  <ShieldCheck />
                )}
                <span>
                  <strong>{cluster.label}</strong>
                  <small>{cluster.detail}</small>
                </span>
                <b>{cluster.count}</b>
              </button>
            ))}
          </div>
        ) : (
          <DataState
            compact
            state="observed-zero"
            title="0 repeated failure clusters"
            description="No shared failing dimension affects two or more represented Agents."
          />
        )}
      </div>
    </section>
  );
}
