"use client";

import { Clock3, History, LoaderCircle, NotebookPen, Send, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { receiptLabel, relativeTime } from "@/features/support/support-ui";
import type { SupportInternalNote, SupportMessage, SupportTicket, SupportTicketHistoryEntry } from "@/types/support";

type SendPayload = {
  body: string;
  senderRole: "it_support" | "security_team";
  kind: "chat" | "security_prompt";
  requiresAcknowledgement: boolean;
  quickReplies: string[];
};

type Props = {
  ticket: SupportTicket;
  messages: SupportMessage[];
  notes: SupportInternalNote[];
  history: SupportTicketHistoryEntry[];
  canMessage: boolean;
  pending: boolean;
  defaultSecurityPrompt?: boolean;
  onSend: (payload: SendPayload) => Promise<boolean>;
  hasOlderMessages?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
};

export function SupportConversation({
  ticket,
  messages,
  notes,
  history,
  canMessage,
  pending,
  defaultSecurityPrompt = false,
  onSend,
  hasOlderMessages = false,
  loadingOlder = false,
  onLoadOlder,
}: Props) {
  const [body, setBody] = useState("");
  const [role, setRole] = useState<"it_support" | "security_team">(
    defaultSecurityPrompt ? "security_team" : "it_support",
  );
  const [securityPrompt, setSecurityPrompt] = useState(defaultSecurityPrompt);
  const endRef = useRef<HTMLDivElement>(null);
  const closed = ticket.state === "closed";
  const timeline = useMemo(
    () =>
      [
        ...messages.map((message) => ({ id: message.id, at: message.createdAt, kind: "message" as const, message })),
        ...notes.map((note) => ({ id: note.id, at: note.createdAt, kind: "note" as const, note })),
        ...history.map((entry) => ({ id: entry.id, at: entry.createdAt, kind: "history" as const, entry })),
      ].sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime()),
    [history, messages, notes],
  );

  useEffect(() => {
    setBody("");
    setRole(defaultSecurityPrompt ? "security_team" : "it_support");
    setSecurityPrompt(defaultSecurityPrompt);
  }, [ticket.id, defaultSecurityPrompt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [ticket.id, messages.length]);

  async function submit() {
    const message = body.trim();
    if (!message || closed) return;
    const sent = await onSend({
      body: message,
      senderRole: role,
      kind: securityPrompt ? "security_prompt" : "chat",
      requiresAcknowledgement: securityPrompt,
      quickReplies: securityPrompt ? ["Yes, this was me", "No, I did not do this", "I am not sure"] : [],
    });
    if (sent) setBody("");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
        {hasOlderMessages && onLoadOlder ? (
          <div className="flex justify-center">
            <Button disabled={loadingOlder} onClick={onLoadOlder} size="sm" variant="outline">
              {loadingOlder ? <LoaderCircle className="animate-spin" /> : null}Load older messages
            </Button>
          </div>
        ) : null}
        {!timeline.length ? (
          <DataState
            className="mx-auto my-12 max-w-lg"
            state="observed-zero"
            title="No case activity yet"
            description="This request has no messages, notes, or lifecycle events in the current store. Support content is not copied into endpoint telemetry."
          />
        ) : null}
        <ol aria-label="Case activity timeline" className="support-case-timeline">
          {timeline.map((item) => {
            if (item.kind === "note")
              return (
                <li data-kind="note" key={item.id}>
                  <span className="support-timeline-marker">
                    <NotebookPen />
                  </span>
                  <article>
                    <header>
                      <strong>Operator note</strong>
                      <time suppressHydrationWarning>{relativeTime(item.at)} ago</time>
                    </header>
                    <p>{item.note.body}</p>
                    <small>{item.note.authorName} · Technician-only</small>
                  </article>
                </li>
              );
            if (item.kind === "history")
              return (
                <li data-kind="event" key={item.id}>
                  <span className="support-timeline-marker">
                    <History />
                  </span>
                  <article>
                    <header>
                      <strong>
                        {item.entry.action === "created" || item.entry.action === "state_changed"
                          ? "System event"
                          : "Action"}
                      </strong>
                      <time suppressHydrationWarning>{relativeTime(item.at)} ago</time>
                    </header>
                    <p>{item.entry.summary}</p>
                    <small>{item.entry.actorName}</small>
                  </article>
                </li>
              );
            const message = item.message;
            const employee = message.senderRole === "employee";
            const security = message.senderRole === "security_team" || message.kind === "security_prompt";
            return (
              <li data-kind={employee ? "user" : "message"} key={message.id}>
                <span className="support-timeline-marker">{employee ? <UserRound /> : <Send />}</span>
                <article className={security ? "is-security" : undefined}>
                  <header>
                    <strong>{employee ? "User message" : security ? "Security message" : "Operator message"}</strong>
                    <time suppressHydrationWarning>{relativeTime(message.createdAt)} ago</time>
                  </header>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span>{message.senderDisplayName}</span>
                    {security ? (
                      <StatusLabel tone="warning">
                        <ShieldCheck className="size-3" />
                        Security
                      </StatusLabel>
                    ) : null}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>
                  {message.quickReplies.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {message.quickReplies.map((reply) => (
                        <span
                          className="rounded-lg border border-border/60 bg-background/40 px-2 py-1 text-xs text-muted-foreground"
                          key={reply}
                        >
                          {reply}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Clock3 className="size-3" />
                    <span suppressHydrationWarning>{relativeTime(message.createdAt)}</span>
                    {!employee ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{receiptLabel(message)}</span>
                        {message.requiresAcknowledgement ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Acknowledgement required</span>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
        <div ref={endRef} />
      </div>

      <footer className="border-t border-border/60 bg-card/55 p-3.5 sm:p-4">
        {!canMessage ? (
          <p className="text-sm text-muted-foreground">Your role has read-only support access.</p>
        ) : closed ? (
          <p className="rounded-lg border border-border/60 bg-background/35 px-3 py-2 text-xs text-muted-foreground">
            This request is closed. Reopen it through the governed case workflow before sending additional messages.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border/60 bg-background/40 p-0.5">
                <button
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${role === "it_support" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
                  onClick={() => setRole("it_support")}
                  type="button"
                >
                  IT Support
                </button>
                <button
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${role === "security_team" ? "bg-warning/10 text-warning" : "text-muted-foreground"}`}
                  onClick={() => setRole("security_team")}
                  type="button"
                >
                  Security Team
                </button>
              </div>
              <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  checked={securityPrompt}
                  className="size-3.5 accent-[var(--warning)]"
                  onChange={(event) => {
                    setSecurityPrompt(event.target.checked);
                    if (event.target.checked) setRole("security_team");
                  }}
                  type="checkbox"
                />
                Require employee acknowledgement
              </label>
            </div>
            {securityPrompt ? (
              <div className="rounded-lg border border-warning/20 bg-warning/[0.05] px-3 py-2 text-xs leading-5 text-muted-foreground">
                <ShieldCheck className="mr-1 inline size-3.5 text-warning" />
                The employee will receive explicit response choices and the ticket remains waiting on the employee until
                acknowledgement/reply truth is received.
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Support message</span>
                <textarea
                  className="min-h-24 w-full resize-y rounded-xl border border-border bg-background/70 px-3 py-2 text-sm leading-6 outline-none focus:border-primary/50"
                  maxLength={4000}
                  onChange={(event) => setBody(event.target.value)}
                  onKeyDown={(event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                      event.preventDefault();
                      void submit();
                    }
                  }}
                  placeholder={
                    securityPrompt
                      ? "Write a security message requiring explicit acknowledgement…"
                      : "Write a secure support message…"
                  }
                  value={body}
                />
                <span className="mt-1 block text-right text-xs text-muted-foreground">
                  {body.length}/4000 · Ctrl/⌘ + Enter to send
                </span>
              </label>
              <Button
                aria-label="Send support message"
                disabled={pending || !body.trim()}
                onClick={() => void submit()}
                size="icon"
              >
                <Send />
              </Button>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
