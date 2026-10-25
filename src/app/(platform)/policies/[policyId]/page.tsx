import {
  CheckCheck,
  Clock3,
  DatabaseZap,
  FileJson2,
  Gauge,
  ShieldCheck,
} from "lucide-react";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { EndpointCommandPanel } from "@/components/operational/endpoint-command-panel";
import { hasPermission } from "@/config/rbac";
import { AgentPolicyEditor } from "@/features/policies/agent-policy-editor";
import { LivePage, LiveTable, MetricGrid } from "@/components/operational/live-operations-ui";
import { StatusLabel } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getLivePolicy } from "@/services/operational-views.service";

export const dynamic = "force-dynamic";

function BooleanState({ value }: { value: boolean }) {
  return <StatusLabel tone={value ? "success" : "neutral"}>{value ? "Enabled" : "Disabled"}</StatusLabel>;
}

function PolicySection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default async function Page({
  params,
}: {
  params: Promise<{ policyId: string }>;
}) {
  const user = await requirePagePermission("policies.view");
  if (!user) redirect("/login");
  const { policyId } = await params;
  const policy = await getLivePolicy(user, policyId);
  if (!policy) notFound();

  const document = policy.document;
  const drift = policy.pending + policy.failed;
  const canManage = hasPermission(user.role, "policies.manage");

  return (
    <LivePage
      eyebrow="Agent policy delivery"
      title={`${policy.id} · v${policy.version}`}
      description="The exact policy document delivered to connected Agents, its acknowledged rollout state, privacy boundary, collection cadence and currently supported endpoint controls."
      observedAt={policy.lastObservedAt}
    >
      <MetricGrid
        items={[
          {
            label: "Assigned",
            value: policy.assignedDevices,
            detail: "Managed endpoints",
            icon: ShieldCheck,
            tone: "info",
          },
          {
            label: "Acknowledged",
            value: policy.acknowledged,
            detail: "Exact policy version",
            icon: CheckCheck,
            tone: policy.acknowledged === policy.assignedDevices ? "success" : "warning",
          },
          {
            label: "Drift",
            value: drift,
            detail: "Pending or failed endpoints",
            icon: Clock3,
            tone: drift ? "warning" : "success",
          },
          {
            label: "Document",
            value: document ? "Verified" : "Unavailable",
            detail: document ? `Schema ${document.schemaVersion}` : "No policy payload returned",
            icon: FileJson2,
            tone: document ? "success" : "warning",
          },
        ]}
      />

      {document ? (
        <>
          <div className="mt-5">
            <AgentPolicyEditor canManage={canManage} document={document} policyId={document.policyId} />
          </div>
          <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <PolicySection
            title="Runtime cadence"
            description="Delivery and upload timing actually returned by the Agent policy endpoint."
          >
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Heartbeat interval</dt>
                <dd className="mt-1 text-lg font-semibold">{document.heartbeatIntervalSeconds}s</dd>
              </div>
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Command polling</dt>
                <dd className="mt-1 text-lg font-semibold">{document.commandPollIntervalSeconds}s</dd>
              </div>
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Maximum event batch</dt>
                <dd className="mt-1 text-lg font-semibold">{document.eventBatch.maximumEvents}</dd>
              </div>
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Maximum batch delay</dt>
                <dd className="mt-1 text-lg font-semibold">{document.eventBatch.maximumDelaySeconds}s</dd>
              </div>
            </dl>
          </PolicySection>

          <PolicySection
            title="Endpoint capabilities"
            description="Capabilities advertised by the assigned Agent build. A disabled capability is not claimed as enforced."
          >
            <div className="grid gap-2 text-sm">
              {[
                ["Device health", document.capabilities.health],
                ["Process activity", document.capabilities.processActivity],
                ["Data movement", document.capabilities.dataMovement],
                ["Network attribution", document.capabilities.networkAttribution],
                ["Safe commands", document.capabilities.safeCommands],
              ].map(([label, value]) => (
                <div className="flex items-center justify-between rounded-xl border border-border/70 px-4 py-3" key={String(label)}>
                  <span>{String(label)}</span>
                  <BooleanState value={Boolean(value)} />
                </div>
              ))}
            </div>
          </PolicySection>

          <PolicySection
            title="Privacy locks"
            description="Hard collection boundaries returned in the policy document. These are safety constraints, not optional UI preferences."
          >
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                ["Raw file content", document.privacy.collectRawFileContent],
                ["Screen content", document.privacy.collectScreenContent],
                ["Keystrokes", document.privacy.collectKeystrokes],
                ["Clipboard content", document.privacy.collectClipboardContent],
                ["Message content", document.privacy.collectMessageContent],
              ].map(([label, collected]) => (
                <div className="flex items-center justify-between rounded-xl border border-border/70 px-4 py-3" key={String(label)}>
                  <span>{String(label)}</span>
                  <StatusLabel tone={collected ? "danger" : "success"}>{collected ? "Collected" : "Not collected"}</StatusLabel>
                </div>
              ))}
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-4 py-3">
                <span>File paths</span>
                <StatusLabel tone="info">{document.privacy.hashFilePaths ? "Hashed" : "Not hashed"}</StatusLabel>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-4 py-3">
                <span>USB serials</span>
                <StatusLabel tone="info">{document.privacy.hashUsbSerials ? "Hashed" : "Not hashed"}</StatusLabel>
              </div>
            </div>
          </PolicySection>

          <PolicySection
            title="Collection scope"
            description="The current data-movement and network allowlist values returned to the Agent. Empty means no server-authored restriction is configured."
          >
            <div className="grid gap-4 text-sm">
              <div>
                <p className="font-medium">Monitored file extensions</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {document.dataMovement.extensions.length ? document.dataMovement.extensions.map((value) => (
                    <StatusLabel key={value} tone="info">{value}</StatusLabel>
                  )) : <span className="text-muted-foreground">No server-authored extension filter.</span>}
                </div>
              </div>
              <div>
                <p className="font-medium">Monitored locations</p>
                <div className="mt-2 grid gap-2">
                  {document.dataMovement.monitoredLocations.length ? document.dataMovement.monitoredLocations.map((value) => (
                    <code className="rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs" key={value}>{value}</code>
                  )) : <span className="text-muted-foreground">No server-authored location list.</span>}
                </div>
              </div>
              <div>
                <p className="font-medium">Approved network destinations</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {document.network.approvedDomains.length ? document.network.approvedDomains.map((value) => (
                    <StatusLabel key={value} tone="success">{value}</StatusLabel>
                  )) : <span className="text-muted-foreground">No server-authored domain allowlist.</span>}
                </div>
              </div>
            </div>
          </PolicySection>

          <PolicySection
            title="Performance contract"
            description="Resource-mode controls currently included in the delivered document."
          >
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Normal mode</dt>
                <dd className="mt-2"><BooleanState value={document.performance.normalMode} /></dd>
              </div>
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Burst mode</dt>
                <dd className="mt-2"><BooleanState value={document.performance.allowBurstMode} /></dd>
              </div>
              <div className="rounded-xl border border-border/70 p-4">
                <dt className="text-xs text-muted-foreground">Burst maximum</dt>
                <dd className="mt-1 text-lg font-semibold">{document.performance.burstModeMaximumSeconds}s</dd>
              </div>
            </dl>
          </PolicySection>

          <PolicySection
            title="Authoring status"
            description="What can and cannot be changed safely with the currently connected Agent contract."
          >
            <div className="rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm leading-6">
              <div className="flex items-center gap-2 font-semibold"><Gauge className="size-4" />Delivery and acknowledgement are live.</div>
              <p className="mt-2 text-muted-foreground">
                The managed endpoint Agent applies acknowledged risk thresholds, rule modes, sensor settings, privacy-safe foreground/clipboard metadata controls, removable-device governance and governed response policy. Local Agent configuration remains the upper safety boundary and cannot be widened remotely.
              </p>
            </div>
          </PolicySection>
          </div>
        </>
      ) : null}

      <LiveTable
        headers={["Endpoint", "Device ID", "State", "Drift", "Controls"]}
        rows={policy.agents.map((agent) => [
          agent.hostname,
          <code className="text-xs" key="device">{agent.deviceId}</code>,
          <StatusLabel key="state" tone={agent.state === "acknowledged" ? "success" : agent.state === "failed" ? "danger" : "warning"}>{agent.state}</StatusLabel>,
          agent.state === "acknowledged" ? "Exact version" : `Expected ${policy.version}`,
          <div className="min-w-[240px]" key="controls"><EndpointCommandPanel agentId={agent.id} compact /></div>,
        ])}
        empty="No endpoint is assigned to this policy."
      />

      {document ? (
        <Card className="mt-5">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><DatabaseZap className="size-4" />Exact policy payload</CardTitle>
              <CardDescription>Canonical server response used for delivery and ETag verification.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <pre className="max-h-[36rem] overflow-auto rounded-2xl border border-border/70 bg-background/60 p-5 text-xs leading-6">{JSON.stringify(document, null, 2)}</pre>
          </CardContent>
        </Card>
      ) : null}
    </LivePage>
  );
}
