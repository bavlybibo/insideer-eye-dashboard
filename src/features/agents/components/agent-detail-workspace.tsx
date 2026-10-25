"use client";

import { Activity, ArrowLeft, Cpu, Database, FileKey, Network, RefreshCw, SquareTerminal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { MetricStrip, PageSurface } from "@/components/experience/surfaces";
import { TextMetadata, TextSecondary } from "@/components/experience/typography";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { UniversalContextBar } from "@/components/shared/universal-context-bar";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { AgentCommandDetailWorkspace } from "@/features/agents/components/agent-command-detail-workspace";
import { AgentActivityTab, AgentPolicyTab } from "@/features/agents/components/agent-detail-activity-policy";
import { Agent0191OperationsTab } from "@/features/agents/components/agent-detail-0191";
import { AgentOverviewTab, AgentSensorsTab } from "@/features/agents/components/agent-detail-overview-sensors";
import { AgentPrivacyTab } from "@/features/agents/components/agent-detail-privacy";
import { AgentManagementMetadataTab } from "@/features/agents/components/agent-management-metadata-tab";
import { canonicalAgentSensorIds } from "@/features/agents/components/agent-sensor-visualization";
import { AgentSupportTab } from "@/features/agents/components/agent-detail-support";
import type { DetailTab } from "@/features/agents/components/agent-detail-shared";
import {
  AgentHealthRing,
  AgentMetric,
  AgentSensorConstellation,
  AgentStatusBadge,
  AgentTruthRibbon,
} from "@/features/agents/components/agent-experience-primitives";
import type { Agent0191OperationalSnapshot, AgentDetail } from "@/types/agent-control-plane";
import type { AgentSupportContext } from "@/types/support";
import { agentProviderIdentity, agentRemoteActionsAllowed, linuxReadOnlyCapabilities } from "@/lib/agents/provider-profile";

export function AgentDetailWorkspace({
  initial,
  initialTab = "overview",
  agent0191,
  canApproveTechnician,
  canManageEndpoint,
  canCreateCommand,
  canManageAgent,
  support,
}: {
  initial: AgentDetail;
  initialTab?: DetailTab;
  agent0191: Agent0191OperationalSnapshot;
  canApproveTechnician: boolean;
  canManageEndpoint: boolean;
  canCreateCommand: boolean;
  canManageAgent: boolean;
  support?: AgentSupportContext;
}) {
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [commands, setCommands] = useState(initial.commands);
  const agent = initial.agent;
  const latestHeartbeat = initial.heartbeats[0];
  const tabs = [
    { value: "overview" as const, label: "Overview" },
    { value: "sensors" as const, label: "Sensors", count: agent.os === "linux" ? linuxReadOnlyCapabilities.length : canonicalAgentSensorIds.length },
    { value: "operations" as const, label: "Endpoint ops" },
    { value: "activity" as const, label: "Activity", count: initial.events.length },
    { value: "policy" as const, label: "Policy" },
    { value: "commands" as const, label: "Commands", count: commands.length },
    { value: "management" as const, label: "Management" },
    ...(support
      ? [
          {
            value: "support" as const,
            label: "Support",
            count: support.summary.openTickets + support.summary.activeSessions,
          },
        ]
      : []),
    { value: "privacy" as const, label: "Privacy & integrity" },
  ];

  return (
    <PageContainer className="v25-agents-page agent-detail-page pb-16">
      <div className="mb-4">
        <Button asChild variant="ghost">
          <Link href="/agents">
            <ArrowLeft /> Back to Fleet
          </Link>
        </Button>
      </div>
      <PageHeader
        title={agent.hostname}
        description="A living endpoint anatomy connecting server-calculated health, bounded capabilities, telemetry evidence, policy and governed command outcomes."
        metadata={
          <>
            <AgentStatusBadge status={agent.status} />
            <span>
              {agent.os} · {agent.architecture}
            </span>
            <span>v{agent.version}</span>
            <span>{agentProviderIdentity(agent.os)}</span>
            <span>
              {agent.departmentName} · {agent.siteName}
            </span>
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/endpoint-control?agent=${encodeURIComponent(agent.id)}&tab=overview&origin=${encodeURIComponent(`/agents/${agent.id}`)}`}>
                <SquareTerminal /> Endpoint Control
              </Link>
            </Button>
            <Button variant="outline" onClick={() => window.location.reload()}>
              <RefreshCw /> Refresh detail
            </Button>
          </div>
        }
      />
      <UniversalContextBar
        freshness={initial.runtime.lastObservedAt ?? agent.updatedAt}
        owner={agent.owner}
        scope={`${agent.departmentName} · ${agent.siteName}`}
        source={initial.runtime.source}
        status={initial.runtime.truthState === "simulated" ? "demo" : agent.status === "offline" ? "stale" : "current"}
      />

      <PageSurface className="agent-detail-hero relative mt-5 grid min-h-[17rem] items-center gap-6 overflow-hidden p-6 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,.65fr)]">
        <div className="agent-detail-hero-identity flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <AgentHealthRing value={agent.healthScore} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <AgentStatusBadge status={agent.status} />
              <StatusLabel
                tone={
                  agent.integrityState === "verified"
                    ? "success"
                    : agent.integrityState === "failed"
                      ? "danger"
                      : "warning"
                }
              >
                Integrity {agent.integrityState}
              </StatusLabel>
            </div>
            <h2>
              {agent.status === "healthy"
                ? agent.os === "linux" ? "Read-only endpoint signals are current." : "Endpoint signals are current and response-ready."
                : "Endpoint confidence is reduced and needs review."}
            </h2>
            <TextSecondary>
              {agent.lastError ??
                `Last heartbeat ${agent.lastHeartbeatAt ?? "not received"}. Policy ${agent.policyState}; telemetry ${agent.telemetryState}.`}
            </TextSecondary>
          </div>
        </div>
        <AgentSensorConstellation
          sensors={agent.sensorStates}
          platform={agent.os}
          centerLabel={agent.version}
          centerDetail="Agent version"
          compact
        />
        <AgentTruthRibbon
          truthState={initial.runtime.truthState}
          providerMode={initial.runtime.providerMode}
          freshness={initial.runtime.dataFreshness}
        />
      </PageSurface>

      <MetricStrip className="agent-metric-strip mt-5 overflow-hidden rounded-2xl bg-card/95 xl:grid-cols-3 2xl:grid-cols-6">
        <AgentMetric
          label="Heartbeat"
          value={agent.status === "offline" ? "Stale" : agent.lastHeartbeatAt ? "Current" : "Unknown"}
          detail={agent.lastHeartbeatAt ?? "No heartbeat"}
          icon={Activity}
          tone={agent.status === "offline" ? "danger" : agent.lastHeartbeatAt ? "success" : "warning"}
        />
        <AgentMetric
          label="Queue depth"
          value={latestHeartbeat?.telemetry.queueDepth ?? agent.queuedTelemetryEvents}
          detail="Events awaiting delivery"
          icon={Database}
          tone={(latestHeartbeat?.telemetry.queueDepth ?? agent.queuedTelemetryEvents) > 0 ? "warning" : "success"}
        />
        <AgentMetric
          label="Policy"
          value={agent.policyState}
          detail={`${agent.policyId} · v${agent.policyVersion}`}
          icon={FileKey}
          tone={agent.policyState === "acknowledged" ? "success" : "warning"}
        />
        <AgentMetric
          label="Telemetry"
          value={agent.telemetryState}
          detail={agent.lastEventAt ?? "No event observed"}
          icon={Network}
          tone={agent.telemetryState === "streaming" ? "success" : "warning"}
        />
        <AgentMetric
          label="CPU"
          value={latestHeartbeat ? `${latestHeartbeat.resources.cpuPercent}%` : "Unknown"}
          detail="Agent service usage"
          icon={Cpu}
          tone="info"
        />
        <AgentMetric
          label="Restarts"
          value={latestHeartbeat?.agent.restartCount ?? "Unknown"}
          detail="Since Agent start"
          icon={RefreshCw}
          tone="neutral"
        />
      </MetricStrip>

      <div className="agent-workstream-bar my-5 flex flex-col gap-3 border-y border-border/60 py-3 xl:flex-row xl:items-center xl:justify-between">
        <Tabs ariaLabel="Agent detail sections" items={tabs} value={tab} onValueChange={setTab} />
        <TextMetadata>
          Contract {initial.runtime.contractVersion} · {initial.runtime.providerMode}
        </TextMetadata>
      </div>

      <main className="agent-workstream-content min-h-[28rem]">
        {tab === "overview" ? <AgentOverviewTab detail={initial} /> : null}
        {tab === "sensors" ? <AgentSensorsTab detail={initial} /> : null}
        {tab === "operations" && agent.os === "linux" ? <p className="p-5 text-sm text-muted-foreground">NOT_SUPPORTED_BY_PROVIDER · Windows endpoint operations are unavailable for this read-only Linux provider.</p> : tab === "operations" ? (
          <Agent0191OperationsTab
            agent={agent}
            snapshot={agent0191}
            canApproveTechnician={canApproveTechnician}
            canManageEndpoint={canManageEndpoint}
          />
        ) : null}
        {tab === "activity" ? <AgentActivityTab detail={initial} /> : null}
        {tab === "policy" ? <AgentPolicyTab detail={initial} /> : null}
        {tab === "commands" && !agentRemoteActionsAllowed(agent) ? <p className="p-5 text-sm text-muted-foreground">LINUX_AGENT · Remote command dispatch is disabled. Local command implementations do not authorize fleet execution.</p> : tab === "commands" ? (
          <AgentCommandDetailWorkspace
            detail={initial}
            commands={commands}
            setCommands={setCommands}
            canCreateCommand={canCreateCommand}
          />
        ) : null}
        {tab === "management" ? <AgentManagementMetadataTab agent={agent} canManage={canManageAgent} /> : null}
        {tab === "support" && support ? <AgentSupportTab support={support} agent={agent} /> : null}
        {tab === "privacy" ? <AgentPrivacyTab detail={initial} /> : null}
      </main>
    </PageContainer>
  );
}
