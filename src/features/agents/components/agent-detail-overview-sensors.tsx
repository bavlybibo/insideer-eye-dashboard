"use client";

import { Activity, FileKey, KeyRound, LockKeyhole, ShieldCheck, Usb, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ContextRail, InsetPanel, PageSurface, Section } from "@/components/experience/surfaces";
import { TextMetadata, TextSecondary } from "@/components/experience/typography";
import { Button } from "@/components/ui/button";
import { StatusLabel } from "@/components/ui/badge";
import {
  AgentIntegrityNotice,
  AgentSectionHeading,
  AgentSensorConstellation,
  AgentSensorStatusBadge,
  AgentTruthRibbon,
} from "@/features/agents/components/agent-experience-primitives";
import {
  Field,
  capabilityCopy as agentCapabilityCopy,
  formatLabel as formatAgentLabel,
} from "@/features/agents/components/agent-detail-shared";
import type { AgentCapabilityId, AgentDetail } from "@/types/agent-control-plane";
import { agentProviderIdentity, providerSensorSnapshots } from "@/lib/agents/provider-profile";
import { sessionPresenceView } from "@/lib/agents/session-presence-view";
import { providerCapabilityCopy, capabilityPrivacyBoundary } from "@/features/agents/components/agent-provider-copy";

export function AgentOverviewTab({ detail }: { detail: AgentDetail }) {
  const { agent } = detail;
  const latestHeartbeat = detail.heartbeats[0];
  const sessionView = sessionPresenceView(agent, latestHeartbeat);
  return (
    <div className="agent-detail-layout grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,.34fr)]">
      <PageSurface>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading
            eyebrow="Answer"
            title={
              agent.status === "healthy"
                ? "This Agent is currently trustworthy for observation."
                : "This Agent needs operational review."
            }
            description={
              agent.status === "healthy"
                ? "Heartbeat, policy acknowledgement and integrity are current. Review the signal details before requesting any action."
                : "One or more freshness, sensor, policy or integrity conditions are reducing confidence in the endpoint view."
            }
          />
          <div className="agent-answer-grid mt-5 grid gap-3 md:grid-cols-3">
            <div>
              <span>What changed</span>
              <strong>
                {agent.lastError ??
                  (agent.lastHeartbeatAt
                    ? `Last heartbeat observed at ${agent.lastHeartbeatAt}`
                    : "No heartbeat has been observed")}
              </strong>
            </div>
            <div>
              <span>Why it matters</span>
              <strong>
                {agent.telemetryState === "streaming"
                  ? "Evidence can reach the existing detection pipeline"
                  : "Evidence freshness may be incomplete"}
              </strong>
            </div>
            <div>
              <span>Safe next step</span>
              <strong>
                {agent.status === "healthy"
                  ? agent.os === "linux" ? "Continue read-only observation" : "Continue observation or run a governed connection test"
                  : agent.os === "linux" ? "Review provider quality and freshness" : "Review the failing layer before issuing a command"}
              </strong>
            </div>
          </div>
        </Section>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading
            eyebrow="Identity"
            title="Operational identity"
            description="Server-scoped identifiers and assignment context used by the Agent Control Plane."
          />
          <dl className="agent-detail-fields mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Agent ID" value={agent.id} mono />
            <Field label="Device ID" value={agent.deviceId} mono />
            <Field label="Enrollment" value={agent.enrollmentId} mono />
            <Field label="First connected" value={agent.firstConnectedAt} />
            <Field label="Last heartbeat" value={agent.lastHeartbeatAt ?? "Not received"} />
            <Field label="Platform" value={`${agent.os} · ${agent.architecture} · v${agent.version}`} />
            <Field label="Policy" value={`${agent.policyId} · v${agent.policyVersion}`} />
            <Field label="Department" value={agent.departmentName} />
            <Field label="Site" value={agent.siteName} />
            <Field label="Installation" value={agent.installationSource} />
            <Field
              label="Queue depth"
              value={`${latestHeartbeat?.telemetry.queueDepth ?? agent.queuedTelemetryEvents} events`}
            />
            <Field
              label="Clock skew"
              value={latestHeartbeat ? `${latestHeartbeat.clock.skewSeconds}s` : "Unavailable"}
            />
          </dl>
        </Section>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading
            eyebrow="Session presence"
            title={agent.os === "linux" ? "Observed Linux session presence" : "Console and RDP truth"}
            description={agent.os === "linux" ? "Logind observations are bounded and may be partial. Lock state and local-console identity remain unknown unless proven." : "Windows SCM transitions reconciled with WTS state. Agent connectivity and user presence remain separate facts."}
          />
          <p className="mt-3 text-sm text-muted-foreground" data-session-state={sessionView.state}>{sessionView.label}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {latestHeartbeat?.sessionPresence?.map((session) => (
              <div className="border-l-2 border-primary/40 py-1 pl-3" key={session.sessionId}>
                <div className="flex items-center gap-2">
                  {session.lockState === "locked" ? <LockKeyhole className="size-4 text-warning" /> : <UserRoundCheck className="size-4 text-success" />}
                  <strong className="text-sm">{session.resolvedUser ?? "Identity unresolved"}</strong>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Session {session.sessionId} · {session.sessionType.toUpperCase()} · {session.connectionState} · {session.lockState}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Transition {session.lastTransitionAt}</p>
                {agent.os === "linux" ? <p className="mt-1 text-xs text-muted-foreground">{session.provider} · {session.providerState} · {sessionView.state}</p> : null}
              </div>
            ))}
          </div>
          {!latestHeartbeat?.sessionPresence?.length ? (
            <p className="mt-4 text-sm text-muted-foreground">
              {sessionView.state === "VALID_EMPTY" ? "The fresh provider snapshot is empty within its declared scope." : "Absence is not established. Heartbeat and process ownership are not substitutes for session provider proof."}
            </p>
          ) : null}
        </Section>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading
            eyebrow="Authoritative current state"
            title="USB device inventory"
            description={agent.os === "linux" ? "Windows USB inventory is unavailable from this Linux provider." : "The latest bounded Windows device-inventory reconciliation. Transition events and transfer correlations are intentionally separate evidence sources."}
          />
          {agent.os === "linux" ? <p className="mt-4 text-sm text-muted-foreground">NOT_SUPPORTED_BY_PROVIDER · Linux read-only integration does not provide Windows USB inventory or physical port control.</p> : latestHeartbeat?.usbInventory ? (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <StatusLabel tone="success">CURRENT SNAPSHOT</StatusLabel>
                <span>{latestHeartbeat.usbInventory.provider.replaceAll("_", " ")}</span>
                <span>Observed {latestHeartbeat.usbInventory.observedAt}</span>
                <span>{latestHeartbeat.usbInventory.devices.filter((device) => device.connected).length} connected</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {latestHeartbeat.usbInventory.devices.filter((device) => device.connected).map((device) => (
                  <div className="border-l-2 border-primary/40 py-1 pl-3" key={device.deviceHash}>
                    <div className="flex items-center gap-2">
                      <Usb className="size-4 text-primary" />
                      <strong className="min-w-0 truncate text-sm">{device.label}</strong>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {device.deviceClass} · {device.isStorage ? "storage" : "non-storage"} · {device.effectiveAccess.replaceAll("_", " ")}
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={device.deviceHash}>
                      {device.deviceHash}
                    </p>
                  </div>
                ))}
              </div>
              {!latestHeartbeat.usbInventory.devices.some((device) => device.connected) ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  The provider completed its current reconciliation and reported zero connected USB devices.
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              The Agent has not reported the versioned current USB inventory contract. Historical connect/remove events are not used to reconstruct current state.
            </p>
          )}
        </Section>
      </PageSurface>
      <ContextRail className="agent-detail-rail">
        <AgentSectionHeading
          eyebrow="Governed action"
          title="Response readiness"
          description="An action is available only when the endpoint and provider can support it honestly."
        />
        <div className="agent-readiness-checks mt-4 grid gap-2">
          <div data-state={agent.status === "healthy" ? "ready" : "warning"}>
            <Activity />
            <span>
              <strong>Connectivity</strong>
              <small>{agent.status === "offline" ? "Endpoint is offline" : "Heartbeat channel available"}</small>
            </span>
          </div>
          <div data-state={agent.capabilities.includes("safe_commands") ? "ready" : "blocked"}>
            <KeyRound />
            <span>
              <strong>Command support</strong>
              <small>
                {agent.os === "linux" ? "Disabled for read-only Linux" : agent.capabilities.includes("safe_commands")
                  ? "Predefined commands supported"
                  : "Safe command sensor unavailable"}
              </small>
            </span>
          </div>
          <div data-state={agent.integrityState === "verified" ? "ready" : "warning"}>
            <ShieldCheck />
            <span>
              <strong>Verification</strong>
              <small>
                {agent.integrityState === "verified" ? "Integrity evidence reported" : "Integrity evidence incomplete"}
              </small>
            </span>
          </div>
          <div data-state={agent.policyState === "acknowledged" ? "ready" : "warning"}>
            <FileKey />
            <span>
              <strong>Policy</strong>
              <small>{formatAgentLabel(agent.policyState)}</small>
            </span>
          </div>
        </div>
        <AgentIntegrityNotice integrity={agent.integrityState} />
        {agent.os === "linux" ? <p className="mt-4 text-sm text-muted-foreground">LINUX_AGENT · Read-only. Remote actions are disabled.</p> : <Button asChild className="mt-4 w-full">
          <Link href={`/agents/${encodeURIComponent(agent.id)}?tab=commands#agent-command-workspace`}>
            Review safe commands
          </Link>
        </Button>}
      </ContextRail>
    </div>
  );
}

export function AgentSensorsTab({ detail }: { detail: AgentDetail }) {
  const [selected, setSelected] = useState<AgentCapabilityId>("health");
  const sensors = providerSensorSnapshots(detail.agent);
  const sensor = sensors.find((item) => item.id === selected);
  const copy = providerCapabilityCopy(detail.agent.os, selected) ?? agentCapabilityCopy[selected] ?? {
    title: formatAgentLabel(selected),
    question: "What operational evidence does this capability provide?",
    description:
      "This capability is reported by the Agent and remains subject to its local policy, support and privacy boundaries.",
  };
  const latestHeartbeat = detail.heartbeats[0];
  const quality = sensor?.quality;
  const loss = quality?.loss;
  const privacyBoundary = capabilityPrivacyBoundary(selected);
  return (
    <PageSurface className="agent-sensors-workspace grid overflow-hidden xl:grid-cols-[minmax(0,1.15fr)_minmax(21rem,.55fr)]">
      <div className="agent-sensors-canvas min-h-[35rem] ie-divider-bottom p-6 xl:border-b-0 xl:border-r">
        <AgentSectionHeading
          eyebrow="Capability evidence"
          title={detail.agent.os === "linux" ? "Six read-only Linux capabilities" : "Eleven canonical endpoint capabilities"}
          description="Select a capability to inspect provider state, coverage, loss, freshness and privacy boundaries reported by the Agent."
        />
        <AgentSensorConstellation
          sensors={sensors}
          platform={detail.agent.os}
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
          <Field label="Provider family" value={agentProviderIdentity(detail.agent.os)} />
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
            value={loss ? `${loss.nativeEventsLost} · ${formatAgentLabel(loss.nativeLossTelemetry)}` : "Not reported"}
          />
          <Field
            label="Native buffer loss"
            value={
              loss ? `${loss.nativeRealtimeBuffersLost} realtime · ${loss.nativeLogBuffersLost} log` : "Not reported"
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
