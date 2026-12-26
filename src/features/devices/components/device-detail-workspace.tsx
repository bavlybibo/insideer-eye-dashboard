"use client";

import {
  ArrowLeft,
  Clock3,
  FileSearch,
  Laptop,
  LockKeyhole,
  Radio,
  RefreshCcw,
  UserRound,
  MessageSquareMore,
  ScanSearch,
  Server,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { MetricDatum } from "@/components/experience/metric-datum";
import { OperationNotice } from "@/components/experience/operation-notice";

import { ContextRail, MetricStrip, PageSurface } from "@/components/experience/surfaces";
import { TechnicalDetails } from "@/components/experience/technical-details";
import { TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeviceActionDialog } from "@/features/devices/components/device-action-dialog";
import { DeviceIdentityLinker } from "@/features/devices/components/device-identity-linker";
import {
  DeviceActivityTimeline,
  DeviceAnatomy,
  DeviceResponseReadiness,
  DeviceRiskDimensions,
} from "@/features/devices/components/device-signature-sections";
import { AgentStatusIndicator, DeviceStatusBadge, RiskScoreBadge } from "@/features/devices/components/device-ui";
import { useTransientNotice } from "@/hooks/use-transient-notice";
import type { DeviceAction, DeviceDetail } from "@/types/device";

type DeviceIdentitySupportContext = {
  userId: string;
  name: string;
  email: string;
  authority: "iam" | "endpoint_only";
  linkState: "linked" | "unlinked" | "review";
  endpointUserKeys: string[];
  supportSummary?: {
    openTickets: number;
    unreadMessages: number;
    requiresEmployeeAction: number;
    activeRemoteSessions: number;
    latestTicketId?: string;
  };
};

type DeviceModuleTab = {
  id: string;
  label: string;
  route: string;
  moduleId: string;
  state: "enabled" | "degraded" | "unconfigured" | "demo";
  detail: string;
};

export function DeviceDetailWorkspace({
  device,
  canManage,
  canIsolate,
  moduleTabs,
  identitySupportContext,
  canManageIdentity,
  canViewBehavior,
  identityCandidates,
}: {
  device: DeviceDetail;
  canManage: boolean;
  canIsolate: boolean;
  moduleTabs: DeviceModuleTab[];
  identitySupportContext?: DeviceIdentitySupportContext;
  canManageIdentity: boolean;
  canViewBehavior: boolean;
  identityCandidates: Array<{ id: string; name: string; email: string }>;
}) {
  const [action, setAction] = useState<DeviceAction | null>(null);
  const { notice, showNotice, clearNotice } = useTransientNotice(4200);
  const DeviceIcon = device.type === "server" || device.type === "virtual" ? Server : Laptop;

  const responseReady = device.agentStatus === "connected" && device.status !== "offline";

  return (
    <PageContainer className="max-w-[1720px] pb-16 pt-4">
      <Button asChild size="sm" variant="ghost" className="-ml-3">
        <Link href="/devices"><ArrowLeft /> Back to device fleet</Link>
      </Button>

      {canViewBehavior ? <div className="analyst-context-bar"><span>Endpoint investigation</span><Link href={`/behavior-intelligence?endpoint=${encodeURIComponent(device.id)}`}>Related behavior & source evidence</Link><Link href={`/network?q=${encodeURIComponent(device.id)}`}>Network observations</Link></div> : null}
      <PageSurface className="mt-3 border-success/18">
        <header className="grid gap-5 ie-divider-bottom px-5 py-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start xl:px-7 xl:py-6">
          <div className="flex min-w-0 items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-success/10 text-success sm:size-14">
              <DeviceIcon className="size-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DeviceStatusBadge status={device.status} />
                <RiskScoreBadge score={device.riskScore} level={device.riskLevel} />
                <StatusLabel tone={responseReady ? "success" : "warning"}>{responseReady ? "Agent connected" : "Agent unavailable"}</StatusLabel>
              </div>
              <h1 className="mt-3 truncate text-[clamp(1.75rem,2.7vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.045em]">{device.hostname}</h1>
              <TextSecondary className="mt-2">{device.displayName} · {device.os} {device.osVersion} · {device.department}</TextSecondary>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1"><AgentStatusIndicator status={device.agentStatus} /><TextMetadata>Last heartbeat {device.lastSeen}</TextMetadata><TextMetadata>Owner {device.user}</TextMetadata></div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 lg:max-w-[36rem] lg:justify-end">
            {canManage ? <Button variant="outline" onClick={() => setAction("scan")}><ScanSearch /> Connection test</Button> : null}
            {canManage ? <Button variant="outline" onClick={() => setAction("collect-logs")}><FileSearch /> Collect snapshot</Button> : null}
            {canIsolate && device.status !== "isolated" ? <Button disabled title="Device isolation requires a connected EDR/MDM enforcement provider." variant="danger"><LockKeyhole /> Isolation unavailable</Button> : null}
            {canIsolate && device.status === "isolated" ? <Button disabled title="Device release requires the provider that performed isolation."><RefreshCcw /> Release unavailable</Button> : null}
          </div>
        </header>

        <MetricStrip>
          <MetricDatum label="Trust and health" value={String(device.healthScore)} detail={`${device.agentStatus} agent · ${device.encryption}`} />
          <MetricDatum label="Current risk" value={String(device.riskScore)} detail={`${device.riskLevel} review priority`} />
          <MetricDatum label="Exposure" value={String(device.vulnerabilities)} detail={`${device.criticalVulnerabilities} critical vulnerabilities`} />
          <MetricDatum label="Incidents" value={String(device.incidents)} detail={`${device.findings.filter((item) => item.status === "open").length} open findings`} />
        </MetricStrip>

        <OperationNotice
          className="mx-5 mt-5 xl:mx-7"
          message={notice}
          onDismiss={clearNotice}
          tone="info"
        />

        <div className="grid gap-7 px-5 py-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:px-7">
          <main className="min-w-0">
            <DeviceAnatomy device={device} />
            <DeviceRiskDimensions device={device} />
            <DeviceActivityTimeline device={device} />

            <TechnicalDetails className="mt-6" description="Hardware, addressing, and runtime module context">
              <div className="grid gap-5 md:grid-cols-2">
                <dl className="space-y-2">
                  <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Device ID</dt><dd><TextTechnical>{device.id}</TextTechnical></dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Serial</dt><dd><TextTechnical>{device.hardware.serialNumber}</TextTechnical></dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Address</dt><dd><TextTechnical>{device.ipAddress}</TextTechnical></dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Agent version</dt><dd><TextTechnical>{device.agentVersion}</TextTechnical></dd></div>
                </dl>
                <div>
                  <p className="font-semibold text-foreground">Registered entity extensions</p>
                  <div className="mt-2 space-y-2">
                    {moduleTabs.length ? moduleTabs.map((tab) => (
                      <div key={tab.id} className="rounded-lg ie-outline bg-muted/25 p-3">
                        <div className="flex items-center justify-between gap-3"><span className="font-medium text-foreground">{tab.label}</span><StatusLabel tone={tab.state === "enabled" ? "success" : tab.state === "demo" ? "info" : "warning"}>{tab.state}</StatusLabel></div>
                        <p className="mt-1 text-sm leading-5">{tab.detail}</p>
                      </div>
                    )) : <p>No additional entity extensions are available in the current permission and capability scope.</p>}
                  </div>
                </div>
              </div>
            </TechnicalDetails>
          </main>

          <ContextRail aria-label="Device identity, support, and response readiness">
            {identitySupportContext ? (
              <section className="rounded-xl border border-primary/18 bg-primary/[0.035] p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><UserRound className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><strong className="truncate text-sm">{identitySupportContext.name}</strong><StatusLabel tone={identitySupportContext.authority === "iam" ? "success" : "warning"}>{identitySupportContext.authority === "iam" ? "IAM authority" : "Endpoint observed"}</StatusLabel></div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">{identitySupportContext.email}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Link {identitySupportContext.linkState} · {identitySupportContext.endpointUserKeys.length} endpoint key(s)</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-border/50 bg-background/30 p-2"><span className="text-xs uppercase tracking-[0.08em] text-muted-foreground">Open support</span><strong className="mt-1 block text-base">{identitySupportContext.supportSummary?.openTickets ?? 0}</strong></div>
                  <div className="rounded-lg border border-border/50 bg-background/30 p-2"><span className="text-xs uppercase tracking-[0.08em] text-muted-foreground">Remote sessions</span><strong className="mt-1 block text-base">{identitySupportContext.supportSummary?.activeRemoteSessions ?? 0}</strong></div>
                </div>
                <div className="mt-3 grid gap-2">
                  <Button asChild size="sm" variant="outline"><Link href={`/users/${encodeURIComponent(identitySupportContext.userId)}`}><UserRound /> Open User 360</Link></Button>
                  {identitySupportContext.supportSummary ? <Button asChild size="sm" variant="ghost"><Link href="/support"><MessageSquareMore /> Support operations</Link></Button> : null}
                </div>
                {canManageIdentity ? <DeviceIdentityLinker deviceId={device.id} endpointUserKeys={identitySupportContext.endpointUserKeys} candidates={identityCandidates} currentUserId={identitySupportContext.authority === "iam" ? identitySupportContext.userId : undefined} /> : null}
              </section>
            ) : (
              <section className="rounded-xl border border-warning/20 bg-warning/[0.035] p-4"><strong className="text-xs">Identity not linked</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">This endpoint has no resolved Unified Identity binding yet. Device telemetry remains visible without inventing a directory owner.</p></section>
            )}
            <DeviceResponseReadiness device={device} />
            <div className="mt-6 grid gap-2 ie-divider-top pt-5">
              {canManage ? <Button onClick={() => setAction("scan")}><ScanSearch /> Prepare security scan</Button> : null}
              {canManage ? <Button variant="outline" onClick={() => setAction("restart-agent")}><Radio /> Request agent restart</Button> : null}
              {canManage ? <Button variant="ghost" onClick={() => setAction("request-update")}><Clock3 /> Refresh policy</Button> : null}
              {!canManage && !canIsolate ? <p className="rounded-lg border border-warning/25 bg-warning/[0.04] p-3 text-sm leading-5 text-muted-foreground">Your role can review endpoint state but cannot prepare response requests.</p> : null}
            </div>
          </ContextRail>
        </div>
      </PageSurface>

      <DeviceActionDialog
        action={action}
        deviceIds={[device.id]}
        onClose={() => setAction(null)}
        onComplete={(message) => {
          setAction(null);
          showNotice(message);
        }}
      />
    </PageContainer>
  );
}
