"use client";
import { useState } from "react";

import { InsetPanel, PageSurface } from "@/components/experience/surfaces";
import { TextSecondary } from "@/components/experience/typography";
import {
  AgentSectionHeading,
  AgentSensorConstellation,
  AgentSensorStatusBadge,
} from "@/features/agents/components/agent-experience-primitives";
import {
  Field,
  capabilityCopy as agentCapabilityCopy,
  formatLabel as formatAgentLabel,
} from "@/features/agents/components/agent-detail-shared";
import type { AgentCapabilityId, AgentDetail } from "@/types/agent-control-plane";

export function AgentSensorsTab({ detail }: { detail: AgentDetail }) {
  const [selected, setSelected] = useState<AgentCapabilityId>("health");
  const sensor = detail.agent.sensorStates.find((item) => item.id === selected);
  const copy = agentCapabilityCopy[selected] ?? {
    title: formatAgentLabel(selected),
    question: "What operational evidence does this capability provide?",
    description:
      "This capability is reported by the Agent and remains subject to its local policy, support and privacy boundaries.",
  };
  const latestHeartbeat = detail.heartbeats[0];
  const quality = sensor?.quality;
  const loss = quality?.loss;
  const privacyBoundary =
    selected === "process_activity"
      ? "Raw command lines are not required."
      : selected === "registry_activity"
        ? "Arbitrary registry values are not collected."
        : selected === "data_movement"
          ? "File contents are not collected."
          : selected === "network_attribution"
            ? "Packet contents are not inspected."
            : selected === "usb_port_monitoring"
              ? "Raw USB serials and device contents are not collected."
              : selected === "foreground_activity"
                ? "Screen contents, window text and keystrokes are not collected."
                : selected === "clipboard_activity"
                  ? "Clipboard content is not collected."
                  : selected === "removable_transfer_correlation"
                    ? "File contents and raw device serials are not collected."
                    : selected === "safe_commands"
                      ? "Arbitrary shell execution is prohibited."
                      : "Only operational Agent health metadata is collected.";
  return (
    <PageSurface className="agent-sensors-workspace grid overflow-hidden xl:grid-cols-[minmax(0,1.15fr)_minmax(21rem,.55fr)]">
      <div className="agent-sensors-canvas min-h-[35rem] ie-divider-bottom p-6 xl:border-b-0 xl:border-r">
        <AgentSectionHeading
          eyebrow="Capability evidence"
          title="Eleven canonical endpoint capabilities"
          description="Select a capability to inspect provider state, coverage, loss, freshness and privacy boundaries reported by the Agent."
        />
        <AgentSensorConstellation
          sensors={detail.agent.sensorStates}
          selected={selected}
          onSelect={setSelected}
          centerLabel={detail.agent.healthScore.toString()}
          centerDetail="health"
        />
      </div>
      <aside className="agent-sensor-inspector bg-muted/20 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="agent-section-eyebrow">Selected layer</p>
            <h2>{copy.title}</h2>
          </div>
          <AgentSensorStatusBadge state={sensor?.state ?? "not_supported"} />
        </div>
        <h3>{copy.question}</h3>
        <TextSecondary>{copy.description}</TextSecondary>
        <dl className="agent-sensor-details mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Supported" value={sensor?.supported ? "Yes" : "No"} />
          <Field label="Provider" value={quality?.provider ?? "Not reported"} />
          <Field
            label="Collection mode"
            value={quality?.collectionMode ? formatAgentLabel(quality.collectionMode) : "Not reported"}
          />
          <Field
            label="Coverage"
            value={quality ? `${formatAgentLabel(quality.coverage)} · ${quality.coverageScopeId}` : "Not reported"}
          />
          <Field label="Last observed" value={sensor?.lastObservedAt ?? "Not observed"} />
          <Field label="Last provider signal" value={quality?.lastProviderAt ?? "Not reported"} />
          <Field label="Last native event" value={quality?.lastEventAt ?? "Not reported"} />
          <Field label="Last state change" value={quality?.lastStateTransitionAt ?? "Not reported"} />
          <Field label="Provider generation" value={quality?.providerGeneration ?? "Not reported"} />
          <Field label="Edge drops" value={loss?.edgeChannelDropped ?? quality?.droppedEvents ?? "Not reported"} />
          <Field
            label="Native event loss"
            value={
              loss?.nativeLossTelemetry === "available"
                ? String(loss.nativeEventsLost)
                : "Unknown — provider counters unavailable"
            }
          />
          <Field
            label="Native buffer loss"
            value={
              loss?.nativeLossTelemetry === "available"
                ? `${loss.nativeRealtimeBuffersLost} realtime · ${loss.nativeLogBuffersLost} log`
                : "Unknown — provider counters unavailable"
            }
          />
          <Field label="Provider restarts" value={quality?.restartCount ?? "Not reported"} />
          <Field label="Last error" value={sensor?.lastError ?? "None reported"} />
          <Field label="Agent version" value={latestHeartbeat?.agent.version ?? detail.agent.version} />
        </dl>
        {quality?.detail ? <TextSecondary className="mt-4">{quality.detail}</TextSecondary> : null}
        {quality?.providers?.length ? (
          <div className="agent-sensor-provider-list mt-5">
            <p className="font-semibold">Provider composition</p>
            {quality.providers.map((provider) => (
              <div key={provider.providerId} data-state={provider.state}>
                <span>
                  <strong>{provider.provider}</strong>
                  <small>
                    {provider.required ? "Required" : "Optional"} · {formatAgentLabel(provider.collectionMode)}
                  </small>
                </span>
                <span>
                  <strong>{formatAgentLabel(provider.state)}</strong>
                  <small>
                    {formatAgentLabel(provider.coverage)} · generation {provider.providerGeneration}
                  </small>
                </span>
                {provider.detail || provider.state === "error" ? (
                  <p>{provider.detail ?? "Required provider reported an error without detail."}</p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
        <InsetPanel className="mt-5">
          <p className="font-semibold">Privacy boundary</p>
          <TextSecondary className="mt-1">{privacyBoundary}</TextSecondary>
        </InsetPanel>
      </aside>
    </PageSurface>
  );
}
