"use client";

import { Clock3, LoaderCircle, MessageSquareMore, MonitorUp, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { RemoteSupportLivePanel } from "@/features/support/remote-support-live-panel";
import { readSupportApi } from "@/features/support/support-api-client";
import { SupportConversation } from "@/features/support/support-conversation";
import { SupportTicketContextPanel } from "@/features/support/support-ticket-context-panel";
import { SupportTicketQueue } from "@/features/support/support-ticket-queue";
import { SupportWorkspaceOverview } from "@/features/support/support-workspace-overview";
import { useSupportRealtime } from "@/features/support/use-support-realtime";
import { priorityTone, relativeTime, sessionTone, stateTone, timeUntil } from "@/features/support/support-ui";
import type {
  RemoteSupportSession,
  SupportLifecycleActionInput,
  SupportQueueFilter,
  SupportQueuePage,
  SupportRealtimeEvent,
  SupportTeam,
  SupportTicketDetail,
} from "@/types/support";

type Props = {
  initialQueue: SupportQueuePage;
  initialDetail?: SupportTicketDetail;
  canMessage: boolean;
  canAssign: boolean;
  canNote: boolean;
  canResolve: boolean;
  canEscalate: boolean;
  canRemoteView: boolean;
  canRemoteControl: boolean;
  canRemoteElevation: boolean;
  canRemoteItAction: boolean;
  canEndRemote: boolean;
  contextIncidentId?: string;
  environmentId: string;
};

type Notice = { tone: "success" | "error" | "info"; message: string };
type WorkspaceMode = "conversation" | "remote";

function terminalSession(session?: RemoteSupportSession) {
  return !session || ["ended", "declined", "expired", "failed"].includes(session.state);
}

export function SupportWorkspaceView({
  initialQueue,
  initialDetail,
  canMessage,
  canAssign,
  canNote,
  canResolve,
  canEscalate,
  canRemoteView,
  canRemoteControl,
  canRemoteElevation,
  canRemoteItAction,
  canEndRemote,
  contextIncidentId,
  environmentId,
}: Props) {
  const [items, setItems] = useState(initialQueue.items);
  const [summary, setSummary] = useState(initialQueue.summary);
  const [pageInfo, setPageInfo] = useState(initialQueue.pageInfo);
  const [observedAt, setObservedAt] = useState(initialQueue.observedAt);
  const [detail, setDetail] = useState<SupportTicketDetail | undefined>(initialDetail);
  const [selectedId, setSelectedId] = useState(initialDetail?.ticket.id ?? initialQueue.items[0]?.ticket.id ?? "");
  const [queueQuery, setQueueQuery] = useState("");
  const [queueFilter, setQueueFilter] = useState<SupportQueueFilter>(contextIncidentId ? "needs_employee" : "all");
  const [mode, setMode] = useState<WorkspaceMode>("conversation");
  const [notice, setNotice] = useState<Notice>();
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [actionPending, setActionPending] = useState(false);
  const queueRequest = useRef(0);
  const detailRequest = useRef(0);
  const firstQueueEffect = useRef(true);
  const realtimeQueueTimer = useRef<number | undefined>(undefined);
  const realtimeDetailTimer = useRef<number | undefined>(undefined);

  const ticket = detail?.ticket;
  const identity = detail?.identity;
  const messages = detail?.conversation.messages ?? [];
  const session =
    detail?.sessions.find((item) => item.ticketId === ticket?.id && !terminalSession(item)) ??
    detail?.sessions.find((item) => item.ticketId === ticket?.id);

  function queueUrl(cursor?: string) {
    const params = new URLSearchParams({ filter: queueFilter, limit: "50" });
    if (queueQuery.trim()) params.set("query", queueQuery.trim());
    if (cursor) params.set("cursor", cursor);
    return `/api/support?${params.toString()}`;
  }

  async function loadDetail(ticketId: string, options: { olderCursor?: string; quiet?: boolean } = {}) {
    const requestId = ++detailRequest.current;
    if (options.olderCursor) setLoadingOlder(true);
    else if (!options.quiet) setLoadingDetail(true);
    try {
      const params = new URLSearchParams({ messageLimit: "80" });
      if (options.olderCursor) params.set("messageCursor", options.olderCursor);
      const next = await readSupportApi<SupportTicketDetail>(
        `/api/support/tickets/${encodeURIComponent(ticketId)}?${params.toString()}`,
      );
      if (requestId !== detailRequest.current) return;
      if (options.olderCursor) {
        setDetail((current) =>
          current && current.ticket.id === next.ticket.id
            ? {
                ...next,
                conversation: {
                  ...next.conversation,
                  messages: [...next.conversation.messages, ...current.conversation.messages],
                },
              }
            : next,
        );
      } else {
        setDetail(next);
      }
    } catch (error) {
      if (requestId === detailRequest.current)
        setNotice({
          tone: "error",
          message: error instanceof Error ? error.message : "Support request failed to load.",
        });
    } finally {
      if (requestId === detailRequest.current) {
        setLoadingDetail(false);
        setLoadingOlder(false);
      }
    }
  }

  async function replaceQueue() {
    const requestId = ++queueRequest.current;
    setLoadingQueue(true);
    try {
      const page = await readSupportApi<SupportQueuePage>(queueUrl());
      if (requestId !== queueRequest.current) return;
      setItems(page.items);
      setSummary(page.summary);
      setPageInfo(page.pageInfo);
      setObservedAt(page.observedAt);
      const stillVisible = page.items.some((item) => item.ticket.id === selectedId);
      if (!stillVisible) {
        const nextId = page.items[0]?.ticket.id ?? "";
        setSelectedId(nextId);
        setMode("conversation");
        if (nextId) await loadDetail(nextId);
        else setDetail(undefined);
      }
    } catch (error) {
      if (requestId === queueRequest.current)
        setNotice({ tone: "error", message: error instanceof Error ? error.message : "Support queue failed to load." });
    } finally {
      if (requestId === queueRequest.current) setLoadingQueue(false);
    }
  }

  async function loadMoreQueue() {
    if (!pageInfo.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await readSupportApi<SupportQueuePage>(queueUrl(pageInfo.nextCursor));
      setItems((current) => {
        const seen = new Set(current.map((item) => item.ticket.id));
        return [...current, ...page.items.filter((item) => !seen.has(item.ticket.id))];
      });
      setSummary(page.summary);
      setPageInfo(page.pageInfo);
      setObservedAt(page.observedAt);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "More support requests could not be loaded.",
      });
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (firstQueueEffect.current) {
      firstQueueEffect.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void replaceQueue();
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queueFilter, queueQuery]); // queue inputs intentionally drive the server-side read model

  async function selectTicket(id: string) {
    if (id === selectedId && detail?.ticket.id === id) return;
    setSelectedId(id);
    setMode("conversation");
    setNotice(undefined);
    await loadDetail(id);
  }

  async function refreshCurrent() {
    await Promise.all([replaceQueue(), selectedId ? loadDetail(selectedId, { quiet: true }) : Promise.resolve()]);
  }

  function handleRealtimeEvents(events: SupportRealtimeEvent[]) {
    const queueChanged = events.some(
      (event) =>
        event.type.startsWith("ticket.") || event.type === "session.created" || event.type === "session.updated",
    );
    const detailChanged = selectedId && events.some((event) => event.ticketId === selectedId);
    if (queueChanged) {
      if (realtimeQueueTimer.current) window.clearTimeout(realtimeQueueTimer.current);
      realtimeQueueTimer.current = window.setTimeout(() => {
        void replaceQueue();
      }, 140);
    }
    if (detailChanged) {
      if (realtimeDetailTimer.current) window.clearTimeout(realtimeDetailTimer.current);
      realtimeDetailTimer.current = window.setTimeout(() => {
        void loadDetail(selectedId, { quiet: true });
      }, 100);
    }
  }

  const realtime = useSupportRealtime({ environmentId, onEvents: handleRealtimeEvents });

  useEffect(
    () => () => {
      if (realtimeQueueTimer.current) window.clearTimeout(realtimeQueueTimer.current);
      if (realtimeDetailTimer.current) window.clearTimeout(realtimeDetailTimer.current);
    },
    [],
  );

  async function mutate(url: string, payload?: unknown) {
    setActionPending(true);
    setNotice(undefined);
    try {
      const data = await readSupportApi<unknown>(url, {
        method: "POST",
        headers: payload ? { "content-type": "application/json" } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      await refreshCurrent();
      return data;
    } finally {
      setActionPending(false);
    }
  }

  async function sendMessage(payload: {
    body: string;
    senderRole: "it_support" | "security_team";
    kind: "chat" | "security_prompt";
    requiresAcknowledgement: boolean;
    quickReplies: string[];
  }) {
    if (!ticket) return false;
    try {
      await mutate("/api/support/messages", { ticketId: ticket.id, ...payload, relatedEventId: ticket.relatedEventId });
      setNotice({
        tone: "success",
        message: payload.requiresAcknowledgement
          ? "Security prompt queued. The case now waits for employee acknowledgement truth."
          : "Message queued for the employee support channel.",
      });
      return true;
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Message failed." });
      return false;
    }
  }

  async function requestView() {
    if (!ticket) return;
    try {
      await mutate("/api/support/sessions", {
        ticketId: ticket.id,
        reason: `View-only attended support requested for ${ticket.title}. Employee consent is required before any screen provider may activate.`,
      });
      setMode("remote");
      setNotice({
        tone: "success",
        message:
          "View-only consent request created. No screen access exists until the employee accepts and the Agent reports provider truth.",
      });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Remote support request failed." });
    }
  }

  async function sessionAction(action: "request_control" | "request_elevation" | "end") {
    if (!session) return;
    try {
      await mutate(`/api/support/sessions/${encodeURIComponent(session.id)}/action`, {
        action,
        reason:
          action === "end"
            ? "Operator ended the attended support session from the governed support workspace."
            : `Technician requested ${action.replace("request_", "")} for support request ${ticket?.id ?? session.ticketId}.`,
      });
      setNotice({
        tone: "success",
        message:
          action === "end"
            ? "Session end requested and provider access is being revoked."
            : "A separate employee-consent request was created.",
      });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Remote support action failed." });
    }
  }

  async function assignTicket(input: { assignedTeam: SupportTeam; assigneeIamUserId?: string }) {
    if (!ticket) return;
    try {
      await mutate(`/api/support/tickets/${encodeURIComponent(ticket.id)}/assignment`, input);
      setNotice({ tone: "success", message: "Support ownership updated." });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Assignment failed." });
    }
  }

  async function addInternalNote(body: string) {
    if (!ticket) return;
    try {
      await mutate(`/api/support/tickets/${encodeURIComponent(ticket.id)}/notes`, { body });
      setNotice({ tone: "success", message: "Internal technician note added. It was not sent to the employee." });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Internal note failed." });
    }
  }

  async function lifecycleAction(input: SupportLifecycleActionInput) {
    if (!ticket) return;
    try {
      await mutate(`/api/support/tickets/${encodeURIComponent(ticket.id)}/lifecycle`, input);
      setNotice({ tone: "success", message: `Support lifecycle updated: ${input.action.replaceAll("_", " ")}.` });
    } catch (error) {
      setNotice({ tone: "error", message: error instanceof Error ? error.message : "Lifecycle action failed." });
    }
  }

  return (
    <div className="space-y-4">
      <SupportWorkspaceOverview
        contextIncidentId={contextIncidentId}
        filter={queueFilter}
        lastRealtimeAt={realtime.lastEventAt}
        observedAt={observedAt}
        onFilter={setQueueFilter}
        realtimeStatus={realtime.status}
        summary={summary}
      />

      {notice ? (
        <div
          aria-live="polite"
          className={`rounded-xl border px-4 py-3 text-sm ${notice.tone === "error" ? "border-danger/25 bg-danger/[0.06]" : notice.tone === "success" ? "border-success/25 bg-success/[0.05]" : "border-primary/20 bg-primary/[0.05]"}`}
        >
          {notice.message}
        </div>
      ) : null}

      <ElasticWorkspace ariaLabel="Support queue, active case, and controls" className="support-triage-grid min-h-[620px] overflow-hidden rounded-2xl border border-border/70 bg-card/55" variant="queue-primary-context">
        <SupportTicketQueue
          filter={queueFilter}
          hasMore={pageInfo.hasMore}
          items={items}
          loading={loadingQueue}
          loadingMore={loadingMore}
          onFilter={setQueueFilter}
          onLoadMore={() => void loadMoreQueue()}
          onQuery={setQueueQuery}
          onSelect={(id) => void selectTicket(id)}
          query={queueQuery}
          selectedId={selectedId}
        />
        <main className="flex min-h-[680px] min-w-0 flex-col bg-background/18">
          {loadingDetail && !ticket ? (
            <div className="grid flex-1 place-items-center">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                Loading support request…
              </div>
            </div>
          ) : ticket ? (
            <>
              <header className="border-b border-border/60 bg-card/45 px-4 py-3.5 sm:px-5">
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
                      {identity?.name ?? ticket.endpointUserKey ?? "Unlinked endpoint identity"} · {ticket.id} ·{" "}
                      {ticket.category}
                    </p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <span className="block">{ticket.assigneeName ?? ticket.owner}</span>
                    <span>{ticket.assignedTeam.replaceAll("_", " ")}</span>
                  </div>
                </div>
                <div className="mt-3 inline-flex rounded-lg border border-border/60 bg-background/45 p-0.5">
                  <button
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${mode === "conversation" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
                    onClick={() => setMode("conversation")}
                    type="button"
                  >
                    <MessageSquareMore className="size-3.5" />
                    Conversation
                  </button>
                  <button
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${mode === "remote" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
                    onClick={() => setMode("remote")}
                    type="button"
                  >
                    <MonitorUp className="size-3.5" />
                    Remote session
                    {session && !terminalSession(session) ? (
                      <span className="size-1.5 rounded-full bg-success" />
                    ) : null}
                  </button>
                </div>
              </header>

              {mode === "conversation" ? (
                <SupportConversation
                  canMessage={canMessage}
                  defaultSecurityPrompt={Boolean(contextIncidentId)}
                  hasOlderMessages={detail?.conversation.pageInfo.hasMore}
                  loadingOlder={loadingOlder}
                  messages={messages}
                  onLoadOlder={() =>
                    detail?.conversation.pageInfo.nextCursor &&
                    void loadDetail(ticket.id, { olderCursor: detail.conversation.pageInfo.nextCursor })
                  }
                  onSend={sendMessage}
                  pending={actionPending}
                  ticket={ticket}
                />
              ) : (
                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                  {session ? (
                    <div className="mx-auto max-w-5xl space-y-4">
                      <div className="grid gap-3 md:grid-cols-3">
                        <div className="rounded-xl border border-border/70 bg-card/55 p-3">
                          <span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Session</span>
                          <div className="mt-1 flex items-center gap-2">
                            <StatusLabel tone={sessionTone(session)}>{session.state.replaceAll("_", " ")}</StatusLabel>
                            <strong className="text-xs">{session.id}</strong>
                          </div>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-card/55 p-3">
                          <span className="text-xs uppercase tracking-[.12em] text-muted-foreground">
                            Authorized level
                          </span>
                          <strong className="mt-1 block text-xs">{session.accessLevel.replaceAll("_", " ")}</strong>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-card/55 p-3">
                          <span className="text-xs uppercase tracking-[.12em] text-muted-foreground">Technician</span>
                          <strong className="mt-1 block text-xs">{session.technician.displayName}</strong>
                          <span className="text-xs text-muted-foreground">
                            {session.technician.identityVerified ? "Identity verified" : "Identity not verified"}
                          </span>
                        </div>
                      </div>
                      {session.pendingRequest ? (
                        <div className="rounded-xl border border-warning/25 bg-warning/[0.05] p-3 text-xs">
                          <div className="flex items-center gap-2 font-semibold">
                            <Clock3 className="size-4 text-warning" />
                            Employee consent pending
                          </div>
                          <p className="mt-1 text-muted-foreground">{session.pendingRequest.reason}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Requested {relativeTime(session.pendingRequest.requestedAt)} ago · expires{" "}
                            {timeUntil(session.pendingRequest.expiresAt)}
                          </p>
                        </div>
                      ) : null}
                      {session.elevationExpiresAt && session.accessLevel === "elevated" ? (
                        <div className="rounded-xl border border-warning/25 bg-warning/[0.05] px-3 py-2 text-xs text-muted-foreground">
                          <ShieldCheck className="mr-1 inline size-3.5 text-warning" />
                          JIT elevation expires {timeUntil(session.elevationExpiresAt)}.
                        </div>
                      ) : null}
                      <RemoteSupportLivePanel
                        canControl={canRemoteControl}
                        canElevation={canRemoteElevation}
                        canItAction={canRemoteItAction}
                        onNotice={(message, tone = "success") => setNotice({ tone, message })}
                        session={session}
                      />
                      <section className="rounded-xl border border-border/70 bg-card/45 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[.12em] text-muted-foreground">
                              Session audit
                            </p>
                            <h3 className="mt-1 text-xs font-semibold">Consent and provider chronology</h3>
                          </div>
                          <span className="text-xs text-muted-foreground">{session.auditEntries.length} events</span>
                        </div>
                        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                          {session.auditEntries
                            .slice()
                            .reverse()
                            .map((entry) => (
                              <div className="grid grid-cols-[.7rem_minmax(0,1fr)] gap-2" key={entry.id}>
                                <span className="mt-1.5 size-2 rounded-full border border-primary/35 bg-primary/15" />
                                <div className="border-b border-border/45 pb-2">
                                  <p className="text-xs font-medium">{entry.summary}</p>
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {entry.actor} · {relativeTime(entry.observedAt)}
                                    {entry.accessLevel ? ` · ${entry.accessLevel.replaceAll("_", " ")}` : ""}
                                  </p>
                                </div>
                              </div>
                            ))}
                        </div>
                      </section>
                    </div>
                  ) : (
                    <div className="grid min-h-[520px] place-items-center">
                      <div className="w-full max-w-xl space-y-4">
                        <DataState
                          state="observed-zero"
                          title="No attended session for this request"
                          description="Remote support starts with a view-only consent request. Control and JIT elevation are separate, explicit employee decisions."
                        />
                        {canRemoteView && ticket.state !== "closed" ? (
                          <Button className="mx-auto flex" disabled={actionPending} onClick={() => void requestView()}>
                            <MonitorUp />
                            Request view-only consent
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-6 sm:p-8">
              <DataState
                className="w-full max-w-xl"
                state="observed-zero"
                title="No support request selected"
                description="The server-paged queue has no request selected in the current view. No remote access is implied by this empty state."
              />
            </div>
          )}
        </main>

        <SupportTicketContextPanel
          assignees={detail?.assignees ?? []}
          canAssign={canAssign}
          canEndRemote={canEndRemote}
          canEscalate={canEscalate}
          canNote={canNote}
          canRemoteControl={canRemoteControl}
          canRemoteElevation={canRemoteElevation}
          canRemoteView={canRemoteView}
          canResolve={canResolve}
          history={detail?.history ?? []}
          identity={identity}
          notes={detail?.internalNotes ?? []}
          onAssign={assignTicket}
          onLifecycle={lifecycleAction}
          onNote={addInternalNote}
          onRequestView={() => void requestView()}
          onSessionAction={(action) => void sessionAction(action)}
          pending={actionPending}
          session={session}
          ticket={ticket}
        />
      </ElasticWorkspace>
    </div>
  );
}
