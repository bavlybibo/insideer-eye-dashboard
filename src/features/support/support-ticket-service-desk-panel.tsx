"use client";

import { AlertTriangle, CheckCircle2, Clock3, History, NotebookPen, RotateCcw, UserRoundCog } from "lucide-react";
import { useMemo, useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { relativeTime } from "@/features/support/support-ui";
import { supportSlaSnapshot, supportTeamLabel } from "@/services/support-ticket-lifecycle";
import type {
  SupportAssignee,
  SupportInternalNote,
  SupportLifecycleActionInput,
  SupportResolutionCode,
  SupportTeam,
  SupportTicket,
  SupportTicketHistoryEntry,
} from "@/types/support";

const resolutionCodes: Array<{ value: SupportResolutionCode; label: string }> = [
  { value: "resolved", label: "Resolved" },
  { value: "user_education", label: "User education" },
  { value: "configuration_change", label: "Configuration change" },
  { value: "policy_change", label: "Policy change" },
  { value: "software_fix", label: "Software fix" },
  { value: "hardware_fix", label: "Hardware fix" },
  { value: "duplicate", label: "Duplicate" },
  { value: "not_reproducible", label: "Not reproducible" },
  { value: "security_containment", label: "Security containment" },
  { value: "other", label: "Other" },
];

function durationLabel(milliseconds?: number) {
  if (milliseconds === undefined || !Number.isFinite(milliseconds)) return "complete";
  const absolute = Math.abs(milliseconds);
  const minutes = Math.ceil(absolute / 60_000);
  const value = minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.ceil(minutes / 60)}h` : `${Math.ceil(minutes / 1440)}d`;
  return milliseconds < 0 ? `${value} overdue` : `${value} remaining`;
}

function slaTone(state: ReturnType<typeof supportSlaSnapshot>["resolution"]) {
  if (state === "breached") return "danger" as const;
  if (state === "at_risk") return "warning" as const;
  if (state === "paused") return "info" as const;
  if (state === "met") return "success" as const;
  return "neutral" as const;
}

type Props = {
  ticket: SupportTicket;
  assignees: SupportAssignee[];
  notes: SupportInternalNote[];
  history: SupportTicketHistoryEntry[];
  canAssign: boolean;
  canNote: boolean;
  canResolve: boolean;
  canEscalate: boolean;
  hasActiveRemoteSession: boolean;
  pending: boolean;
  onAssign: (input: { assignedTeam: SupportTeam; assigneeIamUserId?: string }) => Promise<void>;
  onNote: (body: string) => Promise<void>;
  onLifecycle: (input: SupportLifecycleActionInput) => Promise<void>;
};

export function SupportTicketServiceDeskPanel(props: Props) {
  const [team, setTeam] = useState<SupportTeam>(props.ticket.assignedTeam);
  const [assigneeId, setAssigneeId] = useState(props.ticket.assigneeIamUserId ?? "");
  const [note, setNote] = useState("");
  const [resolutionCode, setResolutionCode] = useState<SupportResolutionCode>("resolved");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [escalationReason, setEscalationReason] = useState("");
  const sla = useMemo(() => supportSlaSnapshot(props.ticket), [props.ticket]);
  const isTerminal = props.ticket.state === "resolved" || props.ticket.state === "closed";

  async function saveAssignment() {
    await props.onAssign({ assignedTeam: team, assigneeIamUserId: assigneeId || undefined });
  }

  async function addNote() {
    const body = note.trim();
    if (!body) return;
    await props.onNote(body);
    setNote("");
  }

  async function resolve() {
    const summary = resolutionSummary.trim();
    if (!summary) return;
    await props.onLifecycle({ action: "resolve", resolutionCode, resolutionSummary: summary });
    setResolutionSummary("");
  }

  async function escalate() {
    const reason = escalationReason.trim();
    if (!reason) return;
    await props.onLifecycle({ action: "escalate", targetTeam: "security_operations", reason });
    setEscalationReason("");
  }

  return (
    <div className="space-y-3">
      <section className="rounded-xl border border-border/70 bg-card/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Clock3 className="size-4 text-primary" /><strong className="text-xs">SLA control</strong></div>
          {props.ticket.slaPausedAt ? <StatusLabel tone="info">paused</StatusLabel> : null}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border/60 bg-background/40 p-2.5">
            <span className="text-muted-foreground">First response</span>
            <div className="mt-1"><StatusLabel tone={slaTone(sla.firstResponse)}>{sla.firstResponse.replaceAll("_", " ")}</StatusLabel></div>
            <p className="mt-1 text-xs text-muted-foreground">{props.ticket.firstRespondedAt ? `Met ${relativeTime(props.ticket.firstRespondedAt)} ago` : durationLabel(sla.firstResponseRemainingMs)}</p>
          </div>
          <div className="rounded-lg border border-border/60 bg-background/40 p-2.5">
            <span className="text-muted-foreground">Resolution</span>
            <div className="mt-1"><StatusLabel tone={slaTone(sla.resolution)}>{sla.resolution.replaceAll("_", " ")}</StatusLabel></div>
            <p className="mt-1 text-xs text-muted-foreground">{props.ticket.resolvedAt ? `Resolved ${relativeTime(props.ticket.resolvedAt)} ago` : durationLabel(sla.resolutionRemainingMs)}</p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-border/70 bg-card/60 p-3.5">
        <div className="flex items-center gap-2"><UserRoundCog className="size-4 text-primary" /><strong className="text-xs">Ownership</strong></div>
        <p className="mt-1 text-xs text-muted-foreground">{supportTeamLabel(props.ticket.assignedTeam)} · {props.ticket.assigneeName ?? "Unassigned"}</p>
        {props.canAssign && !isTerminal ? <div className="mt-3 space-y-2">
          <Select aria-label="Support team" className="h-9 w-full text-xs" onChange={(event) => setTeam(event.target.value as SupportTeam)} value={team}>
            <option value="it_service_desk">IT Service Desk</option>
            <option value="endpoint_operations">Endpoint Operations</option>
            <option value="security_operations">Security Operations</option>
          </Select>
          <Select aria-label="Support assignee" className="h-9 w-full text-xs" onChange={(event) => setAssigneeId(event.target.value)} value={assigneeId}>
            <option value="">Team queue — unassigned</option>
            {props.assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.name} · {assignee.role.replaceAll("_", " ")}</option>)}
          </Select>
          <Button className="w-full" disabled={props.pending} onClick={() => void saveAssignment()} size="sm" variant="outline">Save assignment</Button>
        </div> : null}
      </section>

      {props.canResolve || props.canEscalate ? <section className="rounded-xl border border-border/70 bg-card/60 p-3.5">
        <div className="flex items-center gap-2"><CheckCircle2 className="size-4 text-primary" /><strong className="text-xs">Lifecycle</strong></div>
        {!isTerminal && props.canResolve ? <div className="mt-3 flex flex-wrap gap-1.5">
          {props.ticket.state === "open" ? <Button disabled={props.pending} onClick={() => void props.onLifecycle({ action: "triage" })} size="sm" variant="outline">Triage</Button> : null}
          {!['in_progress','waiting_on_employee'].includes(props.ticket.state) ? <Button disabled={props.pending} onClick={() => void props.onLifecycle({ action: "start_progress" })} size="sm" variant="outline">Start work</Button> : null}
          {props.ticket.state !== "waiting_on_employee" ? <Button disabled={props.pending} onClick={() => void props.onLifecycle({ action: "wait_employee" })} size="sm" variant="outline">Wait employee</Button> : null}
          {props.ticket.state !== "waiting_on_it" ? <Button disabled={props.pending} onClick={() => void props.onLifecycle({ action: "wait_it" })} size="sm" variant="outline">Needs IT</Button> : null}
        </div> : null}
        {props.hasActiveRemoteSession && props.canResolve ? <p className="mt-3 rounded-lg border border-warning/20 bg-warning/[0.05] p-2 text-xs leading-4 text-muted-foreground">End the attended remote session before resolving or closing this request.</p> : null}
        {!isTerminal && props.canResolve ? <div className="mt-3 space-y-2 border-t border-border/55 pt-3">
          <Select aria-label="Resolution code" className="h-9 w-full text-xs" onChange={(event) => setResolutionCode(event.target.value as SupportResolutionCode)} value={resolutionCode}>
            {resolutionCodes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </Select>
          <textarea className="min-h-20 w-full rounded-xl border border-border/70 bg-input/80 px-3 py-2 text-xs outline-none focus:border-primary/50" maxLength={2000} onChange={(event) => setResolutionSummary(event.target.value)} placeholder="Resolution summary for the case record…" value={resolutionSummary} />
          <Button className="w-full" disabled={props.pending || props.hasActiveRemoteSession || resolutionSummary.trim().length < 3} onClick={() => void resolve()} size="sm"><CheckCircle2 />Resolve request</Button>
        </div> : null}
        {props.ticket.state === "resolved" && props.canResolve ? <div className="mt-3 grid grid-cols-2 gap-2"><Button disabled={props.pending} onClick={() => void props.onLifecycle({ action: "reopen", reason: "Support request reopened by technician for additional work." })} size="sm" variant="outline"><RotateCcw />Reopen</Button><Button disabled={props.pending || props.hasActiveRemoteSession} onClick={() => void props.onLifecycle({ action: "close" })} size="sm">Close</Button></div> : null}
        {props.ticket.state === "closed" && props.canResolve ? <Button className="mt-3 w-full" disabled={props.pending} onClick={() => void props.onLifecycle({ action: "reopen", reason: "Closed support request reopened by technician." })} size="sm" variant="outline"><RotateCcw />Reopen request</Button> : null}
        {!isTerminal && props.canEscalate ? <div className="mt-3 space-y-2 border-t border-border/55 pt-3">
          <textarea className="min-h-16 w-full rounded-xl border border-border/70 bg-input/80 px-3 py-2 text-xs outline-none focus:border-primary/50" maxLength={1000} onChange={(event) => setEscalationReason(event.target.value)} placeholder="Why should Security Operations own this case?" value={escalationReason} />
          <Button className="w-full" disabled={props.pending || escalationReason.trim().length < 3} onClick={() => void escalate()} size="sm" variant="outline"><AlertTriangle />Escalate to Security</Button>
        </div> : null}
      </section> : null}

      {props.canNote ? <section className="rounded-xl border border-border/70 bg-card/60 p-3.5">
        <div className="flex items-center gap-2"><NotebookPen className="size-4 text-primary" /><strong className="text-xs">Internal notes</strong></div>
        <p className="mt-1 text-xs text-muted-foreground">Technician-only. Never sent to the employee or Agent.</p>
        <textarea className="mt-3 min-h-20 w-full rounded-xl border border-border/70 bg-input/80 px-3 py-2 text-xs outline-none focus:border-primary/50" maxLength={8000} onChange={(event) => setNote(event.target.value)} placeholder="Add investigation context, handoff detail, or private troubleshooting notes…" value={note} />
        <Button className="mt-2 w-full" disabled={props.pending || !note.trim()} onClick={() => void addNote()} size="sm" variant="outline">Add internal note</Button>
        <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
          {props.notes.slice(0, 12).map((item) => <div className="rounded-lg border border-border/55 bg-background/35 p-2.5" key={item.id}><p className="whitespace-pre-wrap text-xs leading-5">{item.body}</p><p className="mt-1 text-xs text-muted-foreground">{item.authorName} · {relativeTime(item.createdAt)} ago</p></div>)}
          {!props.notes.length ? <p className="text-xs text-muted-foreground">No internal notes yet.</p> : null}
        </div>
      </section> : null}

      <section className="rounded-xl border border-border/70 bg-card/60 p-3.5">
        <div className="flex items-center gap-2"><History className="size-4 text-primary" /><strong className="text-xs">Case history</strong></div>
        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
          {props.history.slice(0, 20).map((entry) => <div className="border-l border-border/70 pl-2.5" key={entry.id}><p className="text-xs font-medium">{entry.summary}</p><p className="mt-0.5 text-xs text-muted-foreground">{entry.actorName} · {relativeTime(entry.createdAt)} ago</p></div>)}
          {!props.history.length ? <p className="text-xs text-muted-foreground">Lifecycle history starts with the next governed action.</p> : null}
        </div>
      </section>
    </div>
  );
}
