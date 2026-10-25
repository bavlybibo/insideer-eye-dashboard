"use client";

import { ArrowLeft, MessageSquareMore, MonitorUp } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { priorityTone, stateTone } from "@/features/support/support-ui";
import type { RemoteSupportSession, SupportIdentitySummary, SupportTicket } from "@/types/support";

export type SupportCaseMode = "conversation" | "remote";

export function SupportCaseHeader({
  ticket,
  identity,
  session,
  mode,
  onMode,
  onBack,
}: {
  ticket: SupportTicket;
  identity?: SupportIdentitySummary;
  session?: RemoteSupportSession;
  mode: SupportCaseMode;
  onMode: (mode: SupportCaseMode) => void;
  onBack: () => void;
}) {
  const sessionActive = session && !["ended", "declined", "expired", "failed"].includes(session.state);
  return (
    <header className="border-b border-border/60 bg-card/45 px-4 py-3.5 sm:px-5">
      <button className="support-mobile-back" onClick={onBack} type="button">
        <ArrowLeft /> Back to queue
      </button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusLabel tone={stateTone(ticket.state)}>{ticket.state.replaceAll("_", " ")}</StatusLabel>
            <StatusLabel tone={priorityTone(ticket.priority)}>{ticket.priority}</StatusLabel>
            {ticket.unreadMessages ? (
              <StatusLabel tone="info">{ticket.unreadMessages} awaiting employee read</StatusLabel>
            ) : null}
          </div>
          <h2 className="mt-2 truncate text-lg font-semibold">{ticket.title}</h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {identity?.name ?? ticket.endpointUserKey ?? "Unlinked endpoint identity"} · {ticket.id} · {ticket.category}
          </p>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <span className="block">{ticket.assigneeName ?? ticket.owner}</span>
          <span>{ticket.assignedTeam.replaceAll("_", " ")}</span>
        </div>
      </div>
      <div className="mt-3 inline-flex rounded-lg border border-border/60 bg-background/45 p-0.5">
        <button
          aria-pressed={mode === "conversation"}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${mode === "conversation" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
          onClick={() => onMode("conversation")}
          type="button"
        >
          <MessageSquareMore className="size-3.5" />
          Conversation
        </button>
        <button
          aria-pressed={mode === "remote"}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${mode === "remote" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
          onClick={() => onMode("remote")}
          type="button"
        >
          <MonitorUp className="size-3.5" />
          Remote session{sessionActive ? <span className="size-1.5 rounded-full bg-success" /> : null}
        </button>
      </div>
    </header>
  );
}
