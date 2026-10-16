"use client";

import {
  Activity,
  ArrowRight,
  Cpu,
  FileSearch,
  MemoryStick,
  Network,
  Radio,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  Wifi,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Panel, Section } from "@/components/experience/surfaces";
import { DataState } from "@/components/ui/data-state";
import { TechnicalDetails } from "@/components/experience/technical-details";
import { TextBody, TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DeviceDetail, DeviceTimelineEvent } from "@/types/device";

type AnatomyLayerId = "identity" | "agent" | "processes" | "files" | "usb" | "network" | "policies" | "vulnerabilities" | "response";

type AnatomyLayer = {
  id: AnatomyLayerId;
  label: string;
  Icon: typeof UserRound;
  state: "healthy" | "attention" | "unavailable";
  summary: string;
  details: Array<{ label: string; value: string }>;
  href?: string;
};

export function DeviceAnatomy({ device }: { device: DeviceDetail }) {
  const usbEvents = device.timeline.filter((event) => /usb|removable/i.test(`${event.title} ${event.description}`));
  const processEvents = device.timeline.filter((event) => /process|execution|application/i.test(`${event.title} ${event.description}`));
  const fileEvents = device.timeline.filter((event) => /file|download|upload|copy|quarantine/i.test(`${event.title} ${event.description}`));
  const layers = useMemo<AnatomyLayer[]>(() => [
    {
      id: "identity",
      label: "Identity",
      Icon: UserRound,
      state: "healthy",
      summary: `${device.user} is the assigned owner in ${device.department}.`,
      details: [{ label: "Owner", value: device.user }, { label: "Email", value: device.userEmail }, { label: "Manager", value: device.manager }],
      href: `/users?query=${encodeURIComponent(device.user)}`,
    },
    {
      id: "agent",
      label: "Agent",
      Icon: Radio,
      state: device.agentStatus === "connected" ? "healthy" : "attention",
      summary: `Agent ${device.agentVersion} is ${device.agentStatus}; last heartbeat ${device.lastSeen}.`,
      details: [{ label: "Version", value: device.agentVersion }, { label: "Status", value: device.agentStatus }, { label: "Last heartbeat", value: device.lastSeen }],
    },
    {
      id: "processes",
      label: "Processes",
      Icon: Cpu,
      state: processEvents.length ? "healthy" : "unavailable",
      summary: processEvents.length ? `${processEvents.length} process-related events are available.` : "Process event details are not available in the current device snapshot.",
      details: processEvents.slice(0, 3).map((event) => ({ label: event.title, value: event.timestamp })),
    },
    {
      id: "files",
      label: "Files",
      Icon: FileSearch,
      state: fileEvents.length ? "attention" : "unavailable",
      summary: fileEvents.length ? `${fileEvents.length} file-related events require contextual review.` : "File metadata has not been provided for this device snapshot.",
      details: fileEvents.slice(0, 3).map((event) => ({ label: event.title, value: event.timestamp })),
    },
    {
      id: "usb",
      label: "Removable media",
      Icon: MemoryStick,
      state: usbEvents.length ? "attention" : "unavailable",
      summary: usbEvents.length ? `${usbEvents.length} removable-media events are linked.` : "No removable-media telemetry is available in this snapshot.",
      details: usbEvents.slice(0, 3).map((event) => ({ label: event.title, value: event.timestamp })),
    },
    {
      id: "network",
      label: "Network",
      Icon: Network,
      state: device.connections.some((item) => item.risk === "critical" || item.risk === "high") ? "attention" : device.connections.length ? "healthy" : "unavailable",
      summary: device.connections.length ? `${device.connections.length} destination relationships are available.` : "No connection metadata is available.",
      details: device.connections.slice(0, 3).map((item) => ({ label: item.domain, value: `${item.destination}:${item.port}` })),
      href: `/network?query=${encodeURIComponent(device.hostname)}`,
    },
    {
      id: "policies",
      label: "Policies",
      Icon: ScrollText,
      state: device.policies.some((item) => item.status === "conflict") ? "attention" : "healthy",
      summary: `${device.policies.length} effective policy records are linked to this endpoint.`,
      details: device.policies.slice(0, 3).map((item) => ({ label: item.name, value: item.status })),
      href: `/policies?query=${encodeURIComponent(device.policy)}`,
    },
    {
      id: "vulnerabilities",
      label: "Vulnerabilities",
      Icon: ShieldAlert,
      state: device.criticalVulnerabilities || device.findings.some((item) => item.status === "open") ? "attention" : "healthy",
      summary: `${device.vulnerabilities} vulnerabilities and ${device.findings.filter((item) => item.status === "open").length} open findings are represented.`,
      details: device.findings.slice(0, 3).map((item) => ({ label: item.title, value: `${item.severity} · ${item.status}` })),
      href: `/vulnerabilities?query=${encodeURIComponent(device.hostname)}`,
    },
    {
      id: "response",
      label: "Response channel",
      Icon: ShieldCheck,
      state: device.agentStatus === "connected" && device.status !== "offline" ? "healthy" : "attention",
      summary: device.agentStatus === "connected" ? "The endpoint can receive supported governed commands, subject to approval and verification." : "The response channel is not ready because the agent is not connected.",
      details: [{ label: "Connectivity", value: device.status }, { label: "Agent", value: device.agentStatus }, { label: "Verification", value: "Independent evidence required" }],
    },
  ], [device, fileEvents, processEvents, usbEvents]);
  const [selectedId, setSelectedId] = useState<AnatomyLayerId>("agent");
  const selected = layers.find((layer) => layer.id === selectedId) ?? layers[0];

  return (
    <Section aria-labelledby="device-anatomy-title" id="overview" className="pt-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.12em] text-success">Primary visualization</p>
          <h2 id="device-anatomy-title" className="mt-1 text-xl font-semibold tracking-[-0.025em]">Living device anatomy</h2>
          <TextSecondary className="mt-1">Select a layer to update the evidence and response context. Unavailable layers remain explicit.</TextSecondary>
        </div>
        <StatusLabel tone={device.agentStatus === "connected" ? "success" : "warning"}>{device.agentStatus === "connected" ? "Response channel ready" : "Response channel limited"}</StatusLabel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.48fr)]">
        <div className="relative overflow-hidden rounded-2xl ie-outline bg-[radial-gradient(circle_at_50%_50%,color-mix(in_srgb,var(--primary)_8%,transparent),transparent_58%),linear-gradient(color-mix(in_srgb,var(--border)_23%,transparent)_1px,transparent_1px),linear-gradient(90deg,color-mix(in_srgb,var(--border)_23%,transparent)_1px,transparent_1px)] bg-[size:auto,28px_28px,28px_28px] p-5 sm:p-7">
          <div className="mx-auto grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" role="list" aria-label="Device anatomy layers">
            {layers.map((layer) => (
              <button
                key={layer.id}
                id={`anatomy-${layer.id}`}
                type="button"
                aria-pressed={layer.id === selected?.id}
                onClick={() => setSelectedId(layer.id)}
                className={cn(
                  "group min-h-28 rounded-xl border bg-card/94 p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                  layer.id === selected?.id ? "border-primary/35 shadow-[0_18px_42px_-34px_var(--primary)]" : "border-border/65 hover:border-primary/20 hover:bg-accent/35",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className={cn("grid size-8 place-items-center rounded-lg", layer.state === "healthy" ? "bg-success/10 text-success" : layer.state === "attention" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground")}><layer.Icon className="size-4" /></span>
                  <span className={cn("size-2 rounded-full", layer.state === "healthy" ? "bg-success" : layer.state === "attention" ? "bg-warning" : "bg-muted-foreground/45")} aria-label={layer.state} />
                </span>
                <span className="mt-3 block text-sm font-semibold">{layer.label}</span>
                <span className="mt-1 block text-sm leading-5 text-muted-foreground">{layer.state === "healthy" ? "Current" : layer.state === "attention" ? "Needs review" : "Unavailable"}</span>
              </button>
            ))}
          </div>
        </div>

        {selected ? (
          <Panel className="self-stretch">
            <div className="flex items-start gap-3"><span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", selected.state === "healthy" ? "bg-success/10 text-success" : selected.state === "attention" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground")}><selected.Icon className="size-4" /></span><div><TextMetadata>Selected anatomy layer</TextMetadata><h3 className="mt-1 text-base font-semibold">{selected.label}</h3></div></div>
            <TextBody className="mt-4 text-foreground/82">{selected.summary}</TextBody>
            {selected.details.length ? <dl className="mt-4 ie-divided-list/55 border-y border-border/60">{selected.details.map((item) => <div key={`${item.label}-${item.value}`} className="flex justify-between gap-4 py-2.5 text-sm"><dt className="text-muted-foreground">{item.label}</dt><dd className="text-right font-medium">{item.value}</dd></div>)}</dl> : <DataState state="not-collected" compact className="mt-4 min-h-32" description="The current provider contract does not include this layer's event detail." />}
            {selected.href ? <Button asChild className="mt-4" size="sm" variant="outline"><Link href={selected.href}>Open related workspace <ArrowRight /></Link></Button> : null}
          </Panel>
        ) : null}
      </div>
    </Section>
  );
}

export function DeviceRiskDimensions({ device }: { device: DeviceDetail }) {
  const assessment = device.riskAssessment;
  return (
    <Section aria-labelledby="device-risk-title" id="security">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="device-risk-title" className="text-xl font-semibold tracking-[-0.025em]">Device risk dimensions</h2>
          <TextSecondary className="mt-1">Measured values, derived posture, context, and unavailable intelligence are visually separated.</TextSecondary>
        </div>
        {assessment ? <StatusLabel tone={assessment.truthState === "simulated" ? "warning" : assessment.truthState === "provider_observed" ? "success" : "info"}>{assessment.truthState === "simulated" ? "Simulated assessment" : assessment.truthState.replaceAll("_", " ")}</StatusLabel> : null}
      </div>

      {!assessment ? (
        <DataState
          state="not-collected"
          className="mt-5"
          title="Device risk assessment is unavailable"
          description="The page will not generate identity, behavior, policy, or telemetry confidence scores from constants in the browser."
        />
      ) : (
        <>
          {assessment.truthState === "simulated" ? (
            <div className="mt-5 rounded-xl border border-warning/25 bg-warning/[0.045] px-4 py-3 text-sm leading-5 text-muted-foreground">
              Simulated provider values are visibly identified. Direct measurements and derived values identify their source and calculation; unavailable dimensions remain unscored.
            </div>
          ) : null}
          <div className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
            {assessment.dimensions.map((item) => (
              <div key={item.id} className="ie-divider-bottom pb-4 last:border-b-0 md:last:border-b">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{item.label}</span>
                      <StatusLabel tone={item.measurementState === "measured" ? "success" : item.measurementState === "derived" ? "info" : item.measurementState === "unavailable" ? "neutral" : "warning"}>{item.measurementState}</StatusLabel>
                    </div>
                    <TextMetadata className="mt-1 inline-block">Source: {item.source}</TextMetadata>
                  </div>
                  <span className="text-right text-sm font-semibold text-foreground">{item.valueLabel}</span>
                </div>
                {typeof item.score === "number" ? (
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted" aria-label={`${item.label} ${item.score} of 100`}>
                    <div className={cn("h-full rounded-full", item.score >= 80 ? "bg-success" : item.score >= 55 ? "bg-warning" : "bg-danger")} style={{ width: `${Math.max(0, Math.min(100, item.score))}%` }} />
                  </div>
                ) : (
                  <div className="mt-2 flex h-2.5 items-center rounded-full bg-muted px-1" aria-label={`${item.label} has no numeric score`}>
                    <span className="h-1 w-full rounded-full border border-dashed border-muted-foreground/35" />
                  </div>
                )}
                <TextSecondary className="mt-2">{item.detail}</TextSecondary>
                {item.calculation ? <TechnicalDetails className="mt-2" title="How calculated"><p>{item.calculation}</p></TechnicalDetails> : null}
              </div>
            ))}
          </div>
          <TechnicalDetails className="mt-5" description="Assessment provenance and known limitations">
            <dl className="grid gap-2 text-sm sm:grid-cols-3">
              <div><dt className="text-muted-foreground">Calculated</dt><dd>{assessment.calculatedAt}</dd></div>
              <div><dt className="text-muted-foreground">Version</dt><dd><TextTechnical>{assessment.calculationVersion}</TextTechnical></dd></div>
              <div><dt className="text-muted-foreground">Data completeness</dt><dd>{assessment.dataCompleteness}%</dd></div>
            </dl>
            {assessment.limitations.length ? <ul className="mt-3 list-disc space-y-1 pl-5">{assessment.limitations.map((item) => <li key={item}>{item}</li>)}</ul> : null}
          </TechnicalDetails>
        </>
      )}
    </Section>
  );
}

export function DeviceActivityTimeline({ device }: { device: DeviceDetail }) {
  const categories = ["all", "security", "system", "policy", "user", "action"] as const;
  const [category, setCategory] = useState<(typeof categories)[number]>("all");
  const visible = category === "all" ? device.timeline : device.timeline.filter((event) => event.category === category);
  return (
    <Section aria-labelledby="device-activity-title" id="activity">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="device-activity-title" className="text-xl font-semibold tracking-[-0.025em]">Meaningful device activity</h2><TextSecondary className="mt-1">Security, system, policy, user, response, and verification events share one filterable chronology.</TextSecondary></div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter device timeline">{categories.map((item) => <Button key={item} size="sm" variant={category === item ? "secondary" : "ghost"} onClick={() => setCategory(item)} className="capitalize">{item}</Button>)}</div>
      </div>
      {visible.length ? (
        <ol className="mt-5 space-y-0">
          {visible.map((event, index) => <DeviceTimelineRow key={event.id} event={event} connected={index < visible.length - 1} />)}
        </ol>
      ) : (
        <DataState state="no-data-window" className="mt-5" description={`No ${category} events are available in the current time range.`} />
      )}
    </Section>
  );
}

function DeviceTimelineRow({ event, connected }: { event: DeviceTimelineEvent; connected: boolean }) {
  return (
    <li className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
      {connected ? <span className="absolute left-[1.06rem] top-8 h-[calc(100%-1rem)] border-l border-dashed border-border" /> : null}
      <span className={cn("relative z-10 grid size-9 place-items-center rounded-full border", event.tone === "danger" ? "border-danger/25 bg-danger/10 text-danger" : event.tone === "warning" ? "border-warning/25 bg-warning/10 text-warning" : event.tone === "success" ? "border-success/25 bg-success/10 text-success" : "border-info/25 bg-info/10 text-info")}><Activity className="size-4" /></span>
      <div className="ie-divider-bottom pb-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><h3 className="text-sm font-semibold">{event.title}</h3><span>{event.category}</span></div><TextMetadata>{event.timestamp}</TextMetadata></div><TextSecondary className="mt-1">{event.description}</TextSecondary>{event.actor ? <TextMetadata className="mt-2 inline-block">Actor or source: {event.actor}</TextMetadata> : null}</div>
    </li>
  );
}

export function DeviceResponseReadiness({ device }: { device: DeviceDetail }) {
  const online = device.status === "online" || device.status === "isolated";
  const agentReady = device.agentStatus === "connected";
  const providerReady = online && agentReady;
  return (
    <div id="response">
      <div className="flex items-start gap-3"><span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", providerReady ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}><Wifi className="size-4" /></span><div><TextMetadata>Governed response readiness</TextMetadata><h2 className="mt-1 text-lg font-semibold">{providerReady ? "Response channel is available" : "Response channel needs attention"}</h2></div></div>
      <TextSecondary className="mt-3">Availability does not mean an action has been approved, executed, or verified.</TextSecondary>
      <dl className="mt-4 space-y-3 text-sm">
        <Readiness label="Device online" value={online ? "Available" : "Unavailable"} ready={online} />
        <Readiness label="Agent connectivity" value={device.agentStatus} ready={agentReady} />
        <Readiness label="Supported commands" value={providerReady ? "Scan, collect logs, governed isolation" : "Cannot confirm"} ready={providerReady} />
        <Readiness label="Approval" value="Required for isolation and destructive actions" ready={false} />
        <Readiness label="Reversibility" value="Shown per requested action" ready />
        <Readiness label="Verification" value="Independent endpoint evidence required" ready={false} />
      </dl>
      <TechnicalDetails className="mt-4" description="Endpoint and agent identifiers">
        <div className="space-y-2"><p>Device ID: <TextTechnical>{device.id}</TextTechnical></p><p>Agent version: <TextTechnical>{device.agentVersion}</TextTechnical></p><p>Address: <TextTechnical>{device.ipAddress}</TextTechnical></p></div>
      </TechnicalDetails>
    </div>
  );
}

function Readiness({ label, value, ready }: { label: string; value: string; ready: boolean }) {
  return <div className="flex items-start justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className={cn("text-right font-medium capitalize", ready ? "text-success" : "text-warning")}>{value}</dd></div>;
}
