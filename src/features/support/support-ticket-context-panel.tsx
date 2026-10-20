"use client";

import {
  ArrowRight,
  BadgeCheck,
  CircleAlert,
  Laptop,
  LockKeyhole,
  MonitorUp,
  ServerCog,
  ShieldCheck,
  Square,
  UserRound,
} from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SupportTicketServiceDeskPanel } from "@/features/support/support-ticket-service-desk-panel";
import { relativeTime, sessionTone } from "@/features/support/support-ui";
import type {
  RemoteSupportSession,
  SupportAssignee,
  SupportIdentitySummary,
  SupportLifecycleActionInput,
  SupportTeam,
  SupportTicket,
} from "@/types/support";

type Props = {
  ticket?: SupportTicket;
  identity?: SupportIdentitySummary;
  session?: RemoteSupportSession;
  canRemoteView: boolean;
  canRemoteControl: boolean;
  canRemoteElevation: boolean;
  canEndRemote: boolean;
  canAssign: boolean;
  canNote: boolean;
  canResolve: boolean;
  canEscalate: boolean;
  assignees: SupportAssignee[];
  pending: boolean;
  onRequestView: () => void;
  onSessionAction: (action: "request_control" | "request_elevation" | "end") => void;
  onAssign: (input: { assignedTeam: SupportTeam; assigneeIamUserId?: string }) => Promise<void>;
  onNote: (body: string) => Promise<void>;
  onLifecycle: (input: SupportLifecycleActionInput) => Promise<void>;
};

function terminalSession(session?: RemoteSupportSession) {
  return !session || ["ended", "declined", "expired", "failed"].includes(session.state);
}

export function SupportTicketContextPanel({
  ticket,
  identity,
  session,
  canRemoteView,
  canRemoteControl,
  canRemoteElevation,
  canEndRemote,
  canAssign,
  canNote,
  canResolve,
  canEscalate,
  assignees,
  pending,
  onRequestView,
  onSessionAction,
  onAssign,
  onNote,
  onLifecycle,
}: Props) {
  return (
    <aside className="support-context-pane border-t border-border/60 bg-background/38 p-3.5 xl:border-l xl:border-t-0">
      {ticket ? (
        <div className="space-y-3">
          <section className="support-context-section">
            <div className="flex items-center gap-2">
              <UserRound className="size-4 text-primary" />
              <strong className="text-xs">Identity context</strong>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div>
                <span className="text-xs text-muted-foreground">Person</span>
                <p className="font-medium">
                  {identity?.name ?? ticket.endpointUserKey ?? "Unlinked endpoint identity"}
                </p>
              </div>
              {identity ? (
                <>
                  <p className="break-all text-xs text-muted-foreground">{identity.email}</p>
                  <StatusLabel tone={identity.authority === "iam" ? "success" : "warning"}>
                    {identity.authority === "iam" ? "IAM authoritative" : "Endpoint observed only"}
                  </StatusLabel>
                  <div>
                    <Link
                      className="text-xs font-medium text-primary hover:underline"
                      href={`/users/${encodeURIComponent(identity.id)}`}
                    >
                      Open User 360 →
                    </Link>
                  </div>
                </>
              ) : (
                <StatusLabel tone="warning">Unlinked identity</StatusLabel>
              )}
            </div>
          </section>

          <section className="support-context-section">
            <div className="flex items-center gap-2">
              <Laptop className="size-4 text-primary" />
              <strong className="text-xs">Endpoint + case</strong>
            </div>
            <dl className="mt-3 grid gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">Device</dt>
                <dd className="break-all font-medium">{ticket.deviceId}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Agent</dt>
                <dd className="break-all font-medium">{ticket.agentId}</dd>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <dt className="text-muted-foreground">Owner</dt>
                  <dd className="font-medium">{ticket.owner}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Updated</dt>
                  <dd className="font-medium" suppressHydrationWarning>
                    {relativeTime(ticket.updatedAt)}
                  </dd>
                </div>
              </div>
            </dl>
            <nav aria-label="Endpoint support pivots" className="support-context-pivots">
              <Link href={`/agents/${encodeURIComponent(ticket.agentId)}`}>
                <ServerCog />
                Agent detail
                <ArrowRight />
              </Link>
              <Link href={`/endpoint-control?agent=${encodeURIComponent(ticket.agentId)}`}>
                <Laptop />
                Endpoint control
                <ArrowRight />
              </Link>
            </nav>
            {ticket.resolutionSummary ? (
              <div className="support-resolution-truth">
                <strong>Case resolution record</strong>
                <p>{ticket.resolutionSummary}</p>
                <span>
                  {ticket.resolutionCode?.replaceAll("_", " ")} · Case state only; endpoint verification remains
                  separate.
                </span>
              </div>
            ) : null}
          </section>

          <SupportTicketServiceDeskPanel
            assignees={assignees}
            canAssign={canAssign}
            canEscalate={canEscalate}
            canNote={canNote}
            canResolve={canResolve}
            hasActiveRemoteSession={!terminalSession(session)}
            key={ticket.id}
            onAssign={onAssign}
            onLifecycle={onLifecycle}
            onNote={onNote}
            pending={pending}
            ticket={ticket}
          />

          <section className="support-context-section">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MonitorUp className="size-4 text-primary" />
                <strong className="text-xs">Remote authorization</strong>
              </div>
              {session ? (
                <StatusLabel tone={sessionTone(session)}>{session.state.replaceAll("_", " ")}</StatusLabel>
              ) : null}
            </div>
            {session ? (
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="rounded-lg border border-border/60 bg-background/45 p-2.5">
                  <div className="flex items-center gap-2">
                    <BadgeCheck
                      className={`size-4 ${session.technician.identityVerified ? "text-success" : "text-warning"}`}
                    />
                    <strong>{session.technician.displayName}</strong>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-border/60 p-2">
                    <span className="text-muted-foreground">Authorized</span>
                    <strong className="mt-1 block">{session.accessLevel.replaceAll("_", " ")}</strong>
                  </div>
                  <div className="rounded-lg border border-border/60 p-2">
                    <span className="text-muted-foreground">Provider truth</span>
                    <strong className="mt-1 block break-all">{session.providerState.replaceAll("_", " ")}</strong>
                  </div>
                </div>
                {!session.visibleSessionBanner && session.state === "active" ? (
                  <p className="rounded-lg border border-danger/20 bg-danger/[0.05] p-2 leading-5 text-muted-foreground">
                    <CircleAlert className="mr-1 inline size-3.5 text-danger" />
                    Active authorization without a visible employee banner is not eligible for a provider surface.
                  </p>
                ) : null}
                {!session.providerCapabilities?.includes("screen_view") && session.state === "active" ? (
                  <p className="rounded-lg border border-warning/20 bg-warning/[0.05] p-2 leading-5 text-muted-foreground">
                    <CircleAlert className="mr-1 inline size-3.5 text-warning" />
                    Authorization exists, but the Agent has not attested screen-view capability.
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {canRemoteControl &&
                  session.state === "active" &&
                  session.accessLevel === "view_only" &&
                  !session.pendingRequest ? (
                    <Button
                      disabled={pending}
                      onClick={() => onSessionAction("request_control")}
                      size="sm"
                      variant="outline"
                    >
                      <LockKeyhole />
                      Request control
                    </Button>
                  ) : null}
                  {canRemoteElevation &&
                  session.state === "active" &&
                  session.accessLevel === "control" &&
                  !session.pendingRequest ? (
                    <Button
                      disabled={pending}
                      onClick={() => onSessionAction("request_elevation")}
                      size="sm"
                      variant="outline"
                    >
                      <ShieldCheck />
                      Request JIT
                    </Button>
                  ) : null}
                  {canEndRemote && !terminalSession(session) ? (
                    <Button disabled={pending} onClick={() => onSessionAction("end")} size="sm" variant="danger">
                      <Square />
                      End
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="mt-3">
                {canRemoteView && ticket.state !== "closed" ? (
                  <Button className="w-full" disabled={pending} onClick={onRequestView} size="sm" variant="outline">
                    <MonitorUp />
                    Request view-only
                  </Button>
                ) : null}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </aside>
  );
}
