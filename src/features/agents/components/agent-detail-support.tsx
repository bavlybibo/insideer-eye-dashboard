"use client";

import { BadgeCheck, MessageSquareMore, MonitorUp, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { ContextRail, PageSurface, Section } from "@/components/experience/surfaces";
import { StatusLabel } from "@/components/ui/badge";
import { AgentSectionHeading } from "@/features/agents/components/agent-experience-primitives";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { AgentSupportContext } from "@/types/support";

export function AgentSupportTab({ support, agent }: { support: AgentSupportContext; agent: ManagedAgentRecord }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,.34fr)]">
      <PageSurface>
        <Section className="px-5 sm:px-6">
          <AgentSectionHeading eyebrow="Human support context" title="Tickets & Security communication" description="Support content is a dedicated communication domain. It is never copied into endpoint telemetry or used as hidden background surveillance." action={<Link className="text-xs font-semibold text-primary hover:underline" href="/support">Open Support →</Link>} />
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            {[['Open requests', support.summary.openTickets], ['Needs employee', support.summary.needsEmployee], ['Unread', support.summary.unread], ['Active sessions', support.summary.activeSessions]].map(([label, value]) => <div className="rounded-xl border border-border/70 bg-background/40 p-3" key={String(label)}><span className="text-xs uppercase tracking-[.13em] text-muted-foreground">{label}</span><strong className="mt-1 block text-xl">{value}</strong></div>)}
          </div>
          <div className="mt-5 space-y-2">
            {support.tickets.slice(0, 10).map((ticket) => (
              <article className="rounded-xl border border-border/70 bg-background/40 p-3" key={ticket.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-sm">{ticket.title}</strong>
                    <p className="mt-1 text-xs text-muted-foreground">{ticket.id} · {ticket.owner}</p>
                  </div>
                  <div className="flex gap-2">
                    <StatusLabel tone={ticket.requiresEmployeeAction ? "warning" : "neutral"}>
                      {ticket.state.replaceAll("_", " ")}
                    </StatusLabel>
                    {ticket.unreadMessages ? <StatusLabel tone="info">{ticket.unreadMessages} unread</StatusLabel> : null}
                  </div>
                </div>
              </article>
            ))}
            {!support.tickets.length ? <p className="text-sm text-muted-foreground">No support requests are linked to this Agent.</p> : null}
          </div>
        </Section>
        {support.sessions.length ? (
          <Section className="px-5 sm:px-6">
            <AgentSectionHeading
              eyebrow="Attended only"
              title="Remote-support sessions"
              description="View, Control and JIT elevation are separate employee-consent steps. Authorization never implies that a media/input provider is active."
            />
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {support.sessions.slice(0, 8).map((session) => (
                <article className="rounded-xl border border-border/70 bg-background/40 p-3" key={session.id}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2"><BadgeCheck className="size-4 text-success" /><strong className="text-sm">{session.technician.displayName}</strong></div>
                    <StatusLabel tone={session.state === "active" ? "success" : session.state === "failed" ? "danger" : "warning"}>
                      {session.state.replaceAll("_", " ")}
                    </StatusLabel>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{session.accessLevel.replaceAll("_", " ")} · {session.providerState}</p>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    {session.auditEntries.length} audit transcript entries · visible banner {session.visibleSessionBanner ? "required" : "invalid"}
                  </p>
                </article>
              ))}
            </div>
          </Section>
        ) : null}
      </PageSurface>
      <ContextRail>
        <AgentSectionHeading eyebrow="Endpoint binding" title={agent.hostname} description={`${agent.deviceId} · ${agent.version}`} />
        <div className="mt-4 grid gap-3">
          <div className="rounded-xl border border-border/70 p-3"><MessageSquareMore className="size-4 text-primary" /><strong className="mt-2 block text-sm">Dedicated support channel</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">Delivered / displayed / acknowledged / replied receipts remain explicit.</p></div>
          <div className="rounded-xl border border-border/70 p-3"><MonitorUp className="size-4 text-primary" /><strong className="mt-2 block text-sm">Provider truth</strong><p className="mt-1 text-xs leading-5 text-muted-foreground">{agent.os === "linux" ? "NOT_SUPPORTED_BY_PROVIDER · Read-only Linux does not provide attended desktop access. Tickets remain separate communication records." : "Current beta can remain media_provider_pending even after employee consent; the dashboard does not claim screen visibility."}</p></div>
          <div className="rounded-xl border border-border/70 p-3">
            <ShieldCheck className="size-4 text-primary" />
            <strong className="mt-2 block text-sm">Command trust</strong>
            <StatusLabel className="mt-2" tone={agent.os === "linux" ? "neutral" : support.commandTrust.configured ? "success" : "warning"}>
              {agent.os === "linux" ? "Linux remote actions disabled" : support.commandTrust.configured ? `Ed25519 · ${support.commandTrust.keyId ?? "configured"}` : "Signing key not configured"}
            </StatusLabel>
            <p className="mt-2 text-xs text-muted-foreground">Trust root: out-of-band Agent configuration.</p>
          </div>
        </div>
      </ContextRail>
    </div>
  );
}
