"use client";

import { useMemo } from "react";

import { PageSurface } from "@/components/experience/surfaces";
import { TextSecondary } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { AgentSensorConstellation, AgentTruthRibbon } from "@/features/agents/components/agent-experience-primitives";
import { agentFleetCapabilityIds } from "@/features/agents/components/agent-fleet-capabilities";
import type { AgentSensorSnapshot, AgentSensorState } from "@/types/agent-control-plane";
import type { AgentManagementWorkspaceData, ManagedAgent } from "@/types/agent-management";

const statePriority: Record<AgentSensorState, number> = {
  error: 5,
  degraded: 4,
  starting: 3,
  active: 3,
  disabled: 2,
  not_supported: 1,
};

function aggregateFleetSensors(agents: ManagedAgent[]): AgentSensorSnapshot[] {
  return agentFleetCapabilityIds.map((id) => {
    const samples = agents.flatMap((agent) => agent.sensorStates?.filter((sensor) => sensor.id === id) ?? []);
    const strongest = samples.reduce<AgentSensorState>(
      (current, sample) => (statePriority[sample.state] > statePriority[current] ? sample.state : current),
      "not_supported",
    );
    return {
      id,
      state: strongest,
      supported: samples.some((sample) => sample.supported),
      lastObservedAt: samples
        .map((sample) => sample.lastObservedAt)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1),
      lastError: samples.find((sample) => sample.state === "error")?.lastError,
    };
  });
}

export function AgentFleetHero({ data }: { data: AgentManagementWorkspaceData }) {
  const sensors = useMemo(() => aggregateFleetSensors(data.agents), [data.agents]);
  const operatingState =
    data.summary.offline > 0
      ? "Coverage interruption detected"
      : data.summary.attention > 0 || data.summary.outdated > 0
        ? "Fleet requires review"
        : data.summary.installed > 0
          ? "Fleet operating normally"
          : "Waiting for first managed Agent";
  const operatingTone =
    data.summary.offline > 0
      ? "danger"
      : data.summary.attention > 0 || data.summary.outdated > 0
        ? "warning"
        : "success";

  return (
    <PageSurface className="agent-command-deck relative grid min-h-[25rem] overflow-hidden lg:grid-cols-[minmax(0,1.12fr)_minmax(22rem,.88fr)]">
      <div className="agent-command-deck-copy relative z-[1] flex flex-col justify-between p-6 lg:p-9">
        <div className="flex flex-wrap items-center gap-2">
          <StatusLabel tone={operatingTone}>{operatingState}</StatusLabel>
          <span className="ie-inline-meta">{data.environmentLabel}</span>
        </div>
        <div className="mt-6 max-w-2xl">
          <p className="agent-command-deck-eyebrow text-sm font-bold uppercase tracking-[0.16em] text-primary">
            Endpoint operating field
          </p>
          <h2>See which Agents can be trusted, which signals are fading, and which action is safe next.</h2>
          <TextSecondary className="mt-3 max-w-xl">
            Status is calculated by Backend Core from heartbeat age, sensor health, policy acknowledgement, telemetry
            freshness, and integrity—not selected by the endpoint.
          </TextSecondary>
        </div>
        <div className="agent-command-deck-actions mt-8 grid ie-divider-top sm:grid-cols-3">
          <div>
            <span>Decision now</span>
            <strong>
              {data.summary.offline > 0
                ? `Restore ${data.summary.offline} offline Agent${data.summary.offline === 1 ? "" : "s"}`
                : data.summary.attention > 0
                  ? `Review ${data.summary.attention} attention state${data.summary.attention === 1 ? "" : "s"}`
                  : "Maintain verified coverage"}
            </strong>
          </div>
          <div>
            <span>Control-plane state</span>
            <strong>{data.service.label}</strong>
          </div>
          <div>
            <span>Rust Agent</span>
            <strong>{data.externalServiceConnected ? "Observed" : "Not connected"}</strong>
          </div>
        </div>
      </div>
      <div className="agent-command-deck-visual relative z-[1] flex min-h-[24rem] items-center justify-center ie-divider-top p-4 lg:border-l lg:border-t-0">
        <AgentSensorConstellation
          sensors={sensors}
          platform={data.agents.length > 0 && data.agents.every((agent) => agent.os === "linux") ? "linux" : data.agents.some((agent) => agent.os === "linux") ? "mixed" : "windows"}
          centerLabel={`${data.summary.healthy}/${data.summary.installed}`}
          centerDetail="healthy Agents"
        />
        <AgentTruthRibbon
          truthState={
            data.dataFreshnessKind === "simulated"
              ? "simulated"
              : data.externalServiceConnected
                ? "provider_observed"
                : "delayed"
          }
          providerMode={data.activeProviderMode}
          freshness={data.service.lastObservedAt}
        />
      </div>
    </PageSurface>
  );
}
