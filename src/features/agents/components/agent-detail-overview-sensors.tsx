"use client";

import { Activity, FileKey, KeyRound, LockKeyhole, ShieldCheck, Usb, UserRoundCheck } from "lucide-react";
import Link from "next/link";

import { ContextRail, PageSurface, Section } from "@/components/experience/surfaces";
import { Button } from "@/components/ui/button";
import { StatusLabel } from "@/components/ui/badge";
import {
  AgentIntegrityNotice,
  AgentSectionHeading,
} from "@/features/agents/components/agent-experience-primitives";
import {
  Field,
  formatLabel as formatAgentLabel,
} from "@/features/agents/components/agent-detail-shared";
import type { AgentDetail } from "@/types/agent-control-plane";

export function AgentOverviewTab({ detail }: { detail: AgentDetail }) {
  const { agent } = detail;
  const latestHeartbeat = detail.heartbeats[0];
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
                  ? "Continue observation or run a governed connection test"
                  : "Review the failing layer before issuing a command"}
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
            title={agent.os === "windows" ? "Console and RDP truth" : "Native session observations"}
            description={
              agent.os === "windows"
                ? "Windows SCM transitions reconciled with WTS state. Agent connectivity and user presence remain separate facts."
                : "Platform-reported session observations. Unsupported desktop and presence providers are not inferred from Agent connectivity."
            }
          />
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {latestHeartbeat?.sessionPresence?.map((session) => (
              <div className="border-l-2 border-primary/40 py-1 pl-3" key={session.sessionId}>
                <div className="flex items-center gap-2">
                  {session.lockState === "locked" ? (
                    <LockKeyhole className="size-4 text-warning" />
                  ) : (
                    <UserRoundCheck className="size-4 text-success" />
                  )}
                  <strong className="text-sm">{session.resolvedUser ?? "Identity unresolved"}</strong>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Session {session.sessionId} · {session.sessionType.toUpperCase()} · {session.connectionState} ·{" "}
                  {session.lockState}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Transition {session.lastTransitionAt}</p>
              </div>
            ))}
          </div>
          {!latestHeartbeat?.sessionPresence?.length ? (
            <p className="mt-4 text-sm text-muted-foreground">
              No authoritative session presence is available. Heartbeat and process ownership are not used as
              substitutes.
            </p>
          ) : null}
        </Section>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading
            eyebrow="Authoritative current state"
            title="USB device inventory"
            description={
              agent.os === "windows"
                ? "The latest bounded Windows device-inventory reconciliation. Transition events and transfer correlations are intentionally separate evidence sources."
                : "The platform-reported device inventory, when supported. Native transitions, inventory and enforcement remain separate evidence sources."
            }
          />
          {latestHeartbeat?.usbInventory ? (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <StatusLabel tone="success">CURRENT SNAPSHOT</StatusLabel>
                <span>{latestHeartbeat.usbInventory.provider.replaceAll("_", " ")}</span>
                <span>Observed {latestHeartbeat.usbInventory.observedAt}</span>
                <span>
                  {latestHeartbeat.usbInventory.devices.filter((device) => device.connected).length} connected
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {latestHeartbeat.usbInventory.devices
                  .filter((device) => device.connected)
                  .map((device) => (
                    <div className="border-l-2 border-primary/40 py-1 pl-3" key={device.deviceHash}>
                      <div className="flex items-center gap-2">
                        <Usb className="size-4 text-primary" />
                        <strong className="min-w-0 truncate text-sm">{device.label}</strong>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {device.deviceClass} · {device.isStorage ? "storage" : "non-storage"} ·{" "}
                        {device.effectiveAccess.replaceAll("_", " ")}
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
              {"The Agent has not reported the versioned current USB inventory contract. Historical connect/remove events are not used to reconstruct current state."}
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
                {agent.capabilities.includes("safe_commands")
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
        <Button asChild className="mt-4 w-full">
          <Link href={`/agents/${encodeURIComponent(agent.id)}?tab=commands#agent-command-workspace`}>
            Review safe commands
          </Link>
        </Button>
      </ContextRail>
    </div>
  );
}

export { AgentSensorsTab } from "./agent-detail-sensor-inspector";
