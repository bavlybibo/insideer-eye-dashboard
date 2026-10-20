"use client";

import { LoaderCircle, Search } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { Input } from "@/components/ui/input";
import { priorityTone, relativeTime, stateTone } from "@/features/support/support-ui";
import { supportSlaSnapshot } from "@/services/support-ticket-lifecycle";
import type { SupportQueueFilter, SupportQueueItem } from "@/types/support";

export type { SupportQueueFilter } from "@/types/support";

type Props = {
  items: SupportQueueItem[];
  selectedId: string;
  query: string;
  filter: SupportQueueFilter;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onQuery: (value: string) => void;
  onFilter: (value: SupportQueueFilter) => void;
  onSelect: (id: string) => void;
  onLoadMore: () => void;
};

const filters: Array<{ id: SupportQueueFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "needs_it", label: "Needs IT" },
  { id: "needs_employee", label: "Employee" },
  { id: "urgent", label: "Priority" },
  { id: "remote", label: "Remote" },
  { id: "awaiting_read", label: "Awaiting read" },
  { id: "unassigned", label: "Unassigned" },
  { id: "sla_risk", label: "SLA risk" },
];

export function SupportTicketQueue(props: Props) {
  return (
    <aside className="support-queue-pane border-b border-border/60 bg-background/35 xl:border-b-0 xl:border-r">
      <div className="border-b border-border/60 p-3.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search support requests"
            className="h-9 pl-8 pr-8 text-xs"
            onChange={(event) => props.onQuery(event.target.value)}
            placeholder="Search person, request, device…"
            value={props.query}
          />
          {props.loading ? (
            <LoaderCircle className="absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
          ) : null}
        </div>
        <div className="support-queue-filters mt-2 grid grid-cols-2 gap-1">
          {filters.map((item) => (
            <button
              aria-pressed={props.filter === item.id}
              className={`min-w-0 rounded-md border px-2 py-1 text-xs font-medium transition ${props.filter === item.id ? "border-primary/30 bg-primary/10 text-primary" : "border-border/60 text-muted-foreground hover:bg-accent/40"}`}
              key={item.id}
              onClick={() => props.onFilter(item.id)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-[780px] overflow-y-auto p-2">
        {props.items.map(({ ticket, identity, hasActiveRemoteSession, nextAction, blocker, verificationState }) => {
          const sla = supportSlaSnapshot(ticket);
          return (
            <button
              aria-label={`${identity?.name ?? ticket.endpointUserKey ?? "Unlinked endpoint user"}: ${ticket.title}`}
              aria-pressed={ticket.id === props.selectedId}
              className={`mb-1 w-full rounded-xl border p-3 text-left transition ${ticket.id === props.selectedId ? "border-primary/35 bg-primary/[0.08] shadow-[0_10px_28px_-24px_rgba(0,0,0,.7)]" : "border-transparent hover:border-border hover:bg-accent/45"}`}
              key={ticket.id}
              onClick={() => props.onSelect(ticket.id)}
              type="button"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <strong className="block truncate text-xs">
                    {identity?.name ?? ticket.endpointUserKey ?? "Unlinked endpoint user"}
                  </strong>
                  <small className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {identity?.email || ticket.deviceId}
                  </small>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground" suppressHydrationWarning>
                  {relativeTime(ticket.updatedAt)}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm font-medium leading-5">{ticket.title}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <StatusLabel tone={stateTone(ticket.state)}>{ticket.state.replaceAll("_", " ")}</StatusLabel>
                <StatusLabel tone={priorityTone(ticket.priority)}>{ticket.priority}</StatusLabel>
                {hasActiveRemoteSession ? <StatusLabel tone="success">remote</StatusLabel> : null}
                {sla.firstResponse === "breached" || sla.resolution === "breached" ? (
                  <StatusLabel tone="danger">SLA breached</StatusLabel>
                ) : sla.firstResponse === "at_risk" || sla.resolution === "at_risk" ? (
                  <StatusLabel tone="warning">SLA risk</StatusLabel>
                ) : null}
                {ticket.unreadMessages ? (
                  <span className="ml-auto rounded-full border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
                    {ticket.unreadMessages} awaiting read
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 truncate text-xs text-muted-foreground">
                {ticket.assigneeName ?? ticket.owner} · {ticket.assignedTeam.replaceAll("_", " ")}
              </p>
              <p className="mt-1.5 line-clamp-2 text-xs text-foreground">Next: {nextAction}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Verification {verificationState}
                {blocker ? ` · Blocked: ${blocker}` : ""}
              </p>
            </button>
          );
        })}
        {!props.items.length && !props.loading ? (
          <DataState
            compact
            className="m-2"
            state="observed-zero"
            title="No requests match this queue"
            description="Search and filter are evaluated on the server. Change the view or wait for a new support request."
          />
        ) : null}
        {props.hasMore ? (
          <Button
            className="mt-2 w-full"
            disabled={props.loadingMore}
            onClick={props.onLoadMore}
            size="sm"
            variant="outline"
          >
            {props.loadingMore ? <LoaderCircle className="animate-spin" /> : null}Load more requests
          </Button>
        ) : null}
      </div>
    </aside>
  );
}
