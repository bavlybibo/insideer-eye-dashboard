"use client";

import { Activity, CheckCircle2, CircleAlert, Cpu, Database, Filter, Monitor, Network, Search, Usb } from "lucide-react";
import { useMemo, useState } from "react";

import { ContextRail, PageSurface, Section } from "@/components/experience/surfaces";
import { TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { describeTelemetryObservation } from "@/lib/telemetry-observation";
import { Select } from "@/components/ui/select";
import { AgentSectionHeading } from "@/features/agents/components/agent-experience-primitives";
import {
  Field,
  eventCategory as getAgentEventCategory,
  eventSummary as getAgentEventSummary,
  formatLabel as formatAgentLabel,
} from "@/features/agents/components/agent-detail-shared";
import type { ActivityFilter } from "@/features/agents/components/agent-detail-shared";
import type { AgentDetail } from "@/types/agent-control-plane";

function compactEtag(value: string) {
  return value.length <= 36 ? value : `${value.slice(0, 20)}...${value.slice(-12)}`;
}

export function AgentActivityTab({ detail }: { detail: AgentDetail }) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [query, setQuery] = useState("");
  const events = useMemo(
    () =>
      detail.events.filter((event) => {
        const categoryMatches = filter === "all" || getAgentEventCategory(event) === filter;
        const searchable =
          `${event.eventType} ${getAgentEventSummary(event)} ${event.eventId} ${event.correlationId} ${event.source}`.toLowerCase();
        return categoryMatches && searchable.includes(query.trim().toLowerCase());
      }),
    [detail.events, filter, query],
  );

  return (
    <PageSurface className="agent-activity-workspace">
      <div className="agent-activity-header ie-divider-bottom p-5 sm:p-6">
        <AgentSectionHeading
          eyebrow="Evidence"
          title="Privacy-safe activity stream"
          description="Events are already inside the existing telemetry pipeline. Filters change the evidence view without collecting raw file, screen, message or packet content."
          action={<span>{events.length} visible</span>}
        />
        <div className="agent-activity-filters mt-4 grid gap-3 lg:grid-cols-[minmax(15rem,1fr)_minmax(11rem,.3fr)]">
          <label className="agent-search-field">
            <Search />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search event, process, destination…"
            />
          </label>
          <label className="agent-select-field">
            <Filter />
            <Select
              value={filter}
              onChange={(event) => setFilter(event.target.value as ActivityFilter)}
              aria-label="Filter Agent activity"
            >
              <option value="all">All activity</option>
              <option value="process">Processes</option>
              <option value="data">Files and USB</option>
              <option value="network">Network</option>
              <option value="context">Foreground and clipboard</option>
              <option value="registry">Registry persistence</option>
              <option value="health">Agent health</option>
            </Select>
          </label>
        </div>
      </div>
      <div className="agent-evidence-stream ie-divided-list">
        {events.length ? (
          events.map((event) => {
            const category = getAgentEventCategory(event);
            const Icon =
              category === "process"
                ? Cpu
                : category === "data"
                  ? Usb
                  : category === "network"
                    ? Network
                    : category === "context"
                      ? Monitor
                      : category === "registry"
                        ? Database
                        : Activity;
            const evidence = describeTelemetryObservation(event);
            return (
              <article
                className="agent-evidence-capsule grid items-start gap-4 p-5 lg:grid-cols-[auto_minmax(0,1fr)_auto]"
                key={event.eventId}
              >
                <span
                  className="agent-evidence-icon grid size-10 place-items-center rounded-xl bg-primary/10 text-primary [&_svg]:size-4"
                  data-category={category}
                >
                  <Icon />
                </span>
                <div className="agent-evidence-main min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3>{formatAgentLabel(event.eventType)}</h3>
                    <StatusLabel
                      tone={
                        event.truthState === "simulated"
                          ? "info"
                          : event.truthState === "delayed" || event.truthState === "partial"
                            ? "warning"
                            : "success"
                      }
                    >
                      {event.truthState.replaceAll("_", " ")}
                    </StatusLabel>
                  </div>
                  <p>{getAgentEventSummary(event)}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Observation context">
                    <StatusLabel tone="info">{evidence.semantics}</StatusLabel>
                    <StatusLabel tone={evidence.actorObserved ? "info" : "neutral"}>{evidence.actor}</StatusLabel>
                    <span className="text-sm text-muted-foreground">{evidence.coverage}</span>
                  </div>
                  <details className="mt-3 text-sm text-muted-foreground">
                    <summary className="cursor-pointer rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Evidence details</summary>
                    <p className="mt-2 max-w-prose">{evidence.explanation}</p>
                    <div className="agent-evidence-links mt-2 flex flex-wrap gap-2">
                      <TextTechnical>{event.eventId}</TextTechnical>
                      <TextTechnical>{event.correlationId}</TextTechnical>
                      {evidence.processGeneration ? <TextTechnical>Windows creation time: {evidence.processGeneration} × 100 ns</TextTechnical> : null}
                    </div>
                  </details>
                </div>
                <div className="agent-evidence-meta grid justify-items-end gap-1 text-right text-sm text-muted-foreground">
                  <strong>{event.occurredAt}</strong>
                  <span>{event.source}</span>
                  <span>Privacy: {event.privacyClassification}</span>
                </div>
              </article>
            );
          })
        ) : (
          <div className="agent-empty-state">
            <Database />
            <h3>No evidence in this view</h3>
            <p>
              Change the filters or wait for a validated Agent batch. Missing data is not represented as zero activity.
            </p>
          </div>
        )}
      </div>
    </PageSurface>
  );
}

export function AgentPolicyTab({ detail }: { detail: AgentDetail }) {
  const policy = detail.policy;
  const capabilityRows = [
    ["Health", policy.capabilities.health],
    ["Process activity", policy.capabilities.processActivity],
    ["Data movement", policy.capabilities.dataMovement],
    ["Network attribution", policy.capabilities.networkAttribution],
    ["Registry persistence", policy.capabilities.registryActivity],
    ["USB port monitoring", policy.capabilities.usbPortMonitoring],
    ["Foreground activity", policy.capabilities.foregroundActivity],
    ["Clipboard activity", policy.capabilities.clipboardActivity],
    ["Removable transfer correlation", policy.capabilities.removableTransferCorrelation],
    ["Session presence", policy.capabilities.sessionPresence],
    ["Safe commands", policy.capabilities.safeCommands],
  ] as const;
  return (
    <div className="agent-policy-layout grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,.34fr)]">
      <PageSurface>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading
            eyebrow="Policy contract"
            title="Versioned endpoint policy"
            description="The Agent retrieves a bounded document with ETag support and acknowledges the exact version through heartbeat."
          />
          <div
            className="agent-policy-flow mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4"
            aria-label="Agent policy delivery lifecycle"
          >
            {[
              ["Issued", policy.issuedAt],
              ["Retrieved", `ETag ${compactEtag(policy.etag)}`],
              ["Acknowledged", formatAgentLabel(detail.agent.policyState)],
              ["Observed", detail.agent.lastHeartbeatAt ?? "No heartbeat"],
            ].map(([label, value], index) => (
              <div key={label}>
                <span>{index + 1}</span>
                <strong>{label}</strong>
                <small>{value}</small>
              </div>
            ))}
          </div>
        </Section>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading eyebrow="Capabilities" title="Collection and response scope" />
          <div className="agent-capability-matrix mt-4 grid gap-1">
            {capabilityRows.map(([label, enabled]) => (
              <div key={label}>
                <span>{label}</span>
                <StatusLabel tone={enabled ? "success" : "neutral"}>{enabled ? "Enabled" : "Disabled"}</StatusLabel>
              </div>
            ))}
          </div>
        </Section>
      </PageSurface>
      <ContextRail>
        <AgentSectionHeading
          eyebrow="Privacy"
          title="Deliberate omissions"
          description="Disabled collection is a product boundary, not missing implementation."
        />
        <div className="agent-privacy-boundaries mt-4 grid gap-1">
          {Object.entries(policy.privacy).map(([key, value]) => (
            <div key={key}>
              {value ? <CircleAlert data-state="info" /> : <CheckCircle2 data-state="safe" />}
              <span>
                <strong>{formatAgentLabel(key)}</strong>
                <small>{value ? "Enabled by policy" : "Not collected"}</small>
              </span>
            </div>
          ))}
        </div>
        <dl className="agent-policy-meta mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Policy ID" value={policy.policyId} />
          <Field label="Version" value={policy.version} />
          <Field label="Heartbeat interval" value={`${policy.heartbeatIntervalSeconds}s`} />
          <Field label="Command polling" value={`${policy.commandPollIntervalSeconds}s`} />
          <Field label="Batch maximum" value={policy.eventBatch.maximumEvents} />
          <Field label="ETag" value={<span title={policy.etag}>{compactEtag(policy.etag)}</span>} mono />
        </dl>
      </ContextRail>
    </div>
  );
}
