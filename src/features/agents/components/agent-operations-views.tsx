"use client";

import { Boxes, FileClock, KeyRound } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { PageSurface, Panel } from "@/components/experience/surfaces";
import { TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import {
  AgentCommandLifecycle,
  AgentSectionHeading,
  agentCommandTone,
} from "@/features/agents/components/agent-experience-primitives";
import { exactProcessInstanceTargetSummary } from "@/lib/agents/exact-process-instance";
import type { AgentCommand } from "@/types/agent-control-plane";
import type { AgentEnrollmentRecord, AgentRelease } from "@/types/agent-management";


const enrollmentSteps = ["Contract", "Deploy", "Heartbeat", "Connected"] as const;

const enrollmentTone: Record<AgentEnrollmentRecord["state"], "success" | "warning" | "danger" | "info" | "neutral"> = {
  draft: "neutral",
  contract_generated: "info",
  awaiting_deployment: "warning",
  waiting_for_heartbeat: "warning",
  connected: "success",
  expired: "danger",
  cancelled: "neutral",
  failed: "danger",
};

function enrollmentStepIndex(state: AgentEnrollmentRecord["state"]) {
  if (state === "connected") return 3;
  if (state === "waiting_for_heartbeat") return 2;
  if (state === "awaiting_deployment") return 1;
  return 0;
}

export function AgentEnrollmentLifecycleView({ rows }: { rows: AgentEnrollmentRecord[] }) {
  const active = rows.filter((row) => !["connected", "expired", "cancelled", "failed"].includes(row.state)).length;
  return (
    <PageSurface className="agent-enrollment-surface">
      <div className="p-5 sm:p-6">
        <AgentSectionHeading
          eyebrow="Enrollment"
          title="One-time identity contracts"
          description="A token is exposed once, exchanged for one Agent identity, and never returned after refresh. The lifecycle stays visible without exposing secret material."
          action={<div className="flex gap-2"><StatusLabel tone="warning">{active} active</StatusLabel><span>{rows.length} total</span></div>}
        />
      </div>
      <div className="agent-enrollment-list ie-divided-list ie-divider-top">
        {rows.length ? rows.map((item) => {
          const current = enrollmentStepIndex(item.state);
          const terminal = ["expired", "cancelled", "failed"].includes(item.state);
          return (
            <article className="agent-enrollment-row grid items-center gap-5 p-5 lg:grid-cols-[minmax(15rem,.7fr)_minmax(18rem,1fr)_minmax(11rem,auto)]" key={item.id}>
              <div className="agent-enrollment-identity flex min-w-0 items-start gap-3">
                <span className="agent-enrollment-icon grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary [&_svg]:size-4"><KeyRound /></span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3>{item.hostname}</h3>
                    <StatusLabel tone={enrollmentTone[item.state]}>{item.state.replaceAll("_", " ")}</StatusLabel>
                  </div>
                  <TextSecondary>{item.department} · {item.site} · {item.policy}</TextSecondary>
                  <TextTechnical className="mt-2 inline-block">{item.tokenPrefix ?? "prefix unavailable"}</TextTechnical>
                </div>
              </div>
              <div className="agent-enrollment-track grid grid-cols-4" aria-label={`Enrollment state: ${item.state.replaceAll("_", " ")}`}>
                {enrollmentSteps.map((step, index) => (
                  <div key={step} data-mode={terminal && index === current ? "failed" : index < current ? "complete" : index === current ? "current" : "future"}>
                    <span />
                    <small>{step}</small>
                  </div>
                ))}
              </div>
              <div className="agent-enrollment-meta text-sm lg:text-right">
                <span>Expires</span>
                <strong>{item.expiresAt}</strong>
                <TextMetadata>Audit {item.auditReference}</TextMetadata>
              </div>
            </article>
          );
        }) : (
          <div className="agent-empty-state grid min-h-72 place-items-center content-center p-8 text-center [&>svg]:size-8 [&>svg]:text-muted-foreground [&>h3]:mt-4 [&>h3]:font-semibold [&>h3]:text-foreground [&>p]:mt-2 [&>p]:max-w-xl [&>p]:text-sm [&>p]:leading-6 [&>p]:text-muted-foreground [&>button]:mt-4"><KeyRound /><h3>No enrollment contracts</h3><p>Create a one-time bootstrap contract to connect the Native Endpoint Agent.</p></div>
        )}
      </div>
    </PageSurface>
  );
}

function commandGroup(state: AgentCommand["state"]) {
  if (["approval_pending", "approved", "queued"].includes(state)) return "waiting";
  if (["delivered", "acknowledged", "running", "verifying"].includes(state)) return "active";
  if (state === "completed") return "completed";
  if (["failed", "expired"].includes(state)) return "failed";
  return "closed";
}

export function AgentCommandOperationsView({ commands }: { commands: AgentCommand[] }) {
  const counts = commands.reduce<Record<string, number>>((result, command) => {
    const group = commandGroup(command.state);
    result[group] = (result[group] ?? 0) + 1;
    return result;
  }, {});
  return (
    <PageSurface className="agent-command-operations">
      <div className="p-5 sm:p-6">
        <AgentSectionHeading
          eyebrow="Safe command channel"
          title="Governed endpoint operations"
          description="Only predefined low-impact commands are allowed. Request, delivery, execution and verification remain separate events."
          action={<span>{commands.length} commands</span>}
        />
        <div className="agent-command-summary mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <div data-tone="warning"><span>Waiting</span><strong>{counts.waiting ?? 0}</strong></div>
          <div data-tone="info"><span>In progress</span><strong>{counts.active ?? 0}</strong></div>
          <div data-tone="success"><span>Verified completed</span><strong>{counts.completed ?? 0}</strong></div>
          <div data-tone="danger"><span>Failed or expired</span><strong>{counts.failed ?? 0}</strong></div>
        </div>
      </div>
      <div className="agent-command-list ie-divided-list ie-divider-top">
        {commands.length ? commands.map((command) => (
          <article className="agent-command-row p-5" key={command.id}>
            <div className="agent-command-row-head flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3>{command.commandType.replaceAll("_", " ")}</h3>
                  <StatusLabel tone={agentCommandTone[command.state]}>{command.state.replaceAll("_", " ")}</StatusLabel>
                </div>
                <TextSecondary>{command.reason}</TextSecondary>
                {command.commandType === "terminate_process" ? <TextMetadata className="mt-1 block">{exactProcessInstanceTargetSummary(command.parameters)}</TextMetadata> : null}
              </div>
              <div className="text-right">
                <Link className="font-medium hover:text-primary" href={`/agents/${encodeURIComponent(command.agentId)}`}>{command.agentId}</Link>
                <TextMetadata className="mt-1 block">Requested by {command.requestedBy}</TextMetadata>
              </div>
            </div>
            <AgentCommandLifecycle state={command.state} />
            <div className="agent-command-row-foot mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
              <TextTechnical>{command.id}</TextTechnical>
              <span>v{command.version}</span>
              <span>{command.createdAt}</span>
              <span>{command.verificationHash ? "Verification evidence stored" : "Not independently verified"}</span>
            </div>
          </article>
        )) : (
          <div className="agent-empty-state grid min-h-72 place-items-center content-center p-8 text-center [&>svg]:size-8 [&>svg]:text-muted-foreground [&>h3]:mt-4 [&>h3]:font-semibold [&>h3]:text-foreground [&>p]:mt-2 [&>p]:max-w-xl [&>p]:text-sm [&>p]:leading-6 [&>p]:text-muted-foreground [&>button]:mt-4"><Boxes /><h3>No command operations</h3><p>Requests will appear here when an authorized operator creates a predefined safe command.</p></div>
        )}
      </div>
    </PageSurface>
  );
}

export function AgentReleaseRingsView({ releases }: { releases: AgentRelease[] }) {
  return (
    <PageSurface className="agent-release-surface">
      <div className="p-5 sm:p-6">
        <AgentSectionHeading
          eyebrow="Releases"
          title="Agent release rings"
          description="Version adoption is visible, while artifact signing and production distribution remain explicit external dependencies."
          action={<span>{releases.length} manifests</span>}
        />
      </div>
      {releases.length ? (
        <div className="agent-release-grid grid gap-4 px-5 pb-5 md:grid-cols-2">
          {releases.map((release) => (
            <Panel className="agent-release-panel p-5" key={release.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="agent-release-version font-mono text-xl font-semibold">v{release.version}</p>
                  <TextSecondary className="capitalize">{release.os} · {release.architecture} · {release.channel}</TextSecondary>
                </div>
                <StatusLabel tone={release.signatureStatus === "verified" ? "success" : release.signatureStatus === "failed" ? "danger" : "warning"}>{release.signatureStatus}</StatusLabel>
              </div>
              <div className="agent-adoption-meter my-5 h-2 overflow-hidden rounded-full bg-border/60" style={{ "--agent-adoption": `${Math.max(0, Math.min(100, release.adoptionPercent))}%` } as CSSProperties}>
                <span />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span>{release.adoptionPercent}% adoption</span>
                <StatusLabel tone={release.artifactState === "available" ? "success" : "info"}>{release.artifactState.replaceAll("_", " ")}</StatusLabel>
              </div>
              <TextMetadata className="mt-3 block">Released {release.releasedAt} · support ends {release.supportEndsAt}</TextMetadata>
            </Panel>
          ))}
        </div>
      ) : (
        <div className="agent-empty-state grid min-h-72 place-items-center content-center p-8 text-center [&>svg]:size-8 [&>svg]:text-muted-foreground [&>h3]:mt-4 [&>h3]:font-semibold [&>h3]:text-foreground [&>p]:mt-2 [&>p]:max-w-xl [&>p]:text-sm [&>p]:leading-6 [&>p]:text-muted-foreground [&>button]:mt-4"><FileClock /><h3>No signed Agent artifact</h3><p>Backend contracts are ready; code signing and artifact distribution remain external production dependencies.</p></div>
      )}
    </PageSurface>
  );
}

