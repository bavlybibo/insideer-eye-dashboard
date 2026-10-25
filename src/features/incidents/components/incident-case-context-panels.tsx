"use client";

import { MessageSquareText, NotebookPen, UsersRound } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import type { IncidentCaseWorkspace } from "@/types/incident-case";

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString();
}

export function CollaboratorPanel({
  workspace,
  canManage,
  open,
  collaboratorId,
  collaboratorRole,
  pending,
  onUserChange,
  onRoleChange,
  onAdd,
}: {
  workspace: IncidentCaseWorkspace;
  canManage: boolean;
  open: boolean;
  collaboratorId: string;
  collaboratorRole: "contributor" | "observer";
  pending: string;
  onUserChange: (value: string) => void;
  onRoleChange: (value: "contributor" | "observer") => void;
  onAdd: () => void;
}) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card/35 p-4">
      <div className="flex items-center gap-2">
        <UsersRound className="size-4" />
        <h3 className="font-semibold">Ownership & collaborators</h3>
      </div>
      <div className="mt-3 space-y-2">
        {workspace.collaborators.map((person) => (
          <div className="rounded-xl border border-border/65 p-3" key={person.userId}>
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm">{person.displayName}</strong>
              <StatusLabel tone="neutral">{person.role}</StatusLabel>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{person.email}</p>
          </div>
        ))}
        {!workspace.collaborators.length ? (
          <DataState compact state="observed-zero" title="0 collaborators" description="No collaborators are assigned to this incident case." />
        ) : null}
      </div>
      {canManage && open ? (
        <div className="mt-3 grid gap-2">
          <select
            className="h-10 rounded-lg ie-outline bg-background px-2 text-sm"
            onChange={(event) => onUserChange(event.target.value)}
            value={collaboratorId}
          >
            <option value="">Select collaborator</option>
            {workspace.availableCollaborators.map((user) => (
              <option key={user.id} value={user.id}>{user.name} · {user.email}</option>
            ))}
          </select>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select
              className="h-10 rounded-lg ie-outline bg-background px-2 text-sm"
              onChange={(event) => onRoleChange(
                event.target.value as "contributor" | "observer",
              )}
              value={collaboratorRole}
            >
              <option value="contributor">Contributor</option>
              <option value="observer">Observer</option>
            </select>
            <Button
              disabled={!collaboratorId || pending === "collaborator"}
              onClick={onAdd}
              size="sm"
            >
              Add
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function InvestigationContextPanel({
  workspace,
  canManage,
  open,
  entryKind,
  entry,
  pending,
  onKindChange,
  onEntryChange,
  onAdd,
}: {
  workspace: IncidentCaseWorkspace;
  canManage: boolean;
  open: boolean;
  entryKind: "comment" | "analyst_note";
  entry: string;
  pending: string;
  onKindChange: (value: "comment" | "analyst_note") => void;
  onEntryChange: (value: string) => void;
  onAdd: () => void;
}) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card/35 p-4">
      <div className="flex items-center gap-2">
        {entryKind === "comment"
          ? <MessageSquareText className="size-4" />
          : <NotebookPen className="size-4" />}
        <h3 className="font-semibold">Investigation context</h3>
      </div>
      {canManage && open ? (
        <div className="mt-3 space-y-2">
          <div className="flex gap-2">
            <Button
              onClick={() => onKindChange("comment")}
              size="sm"
              variant={entryKind === "comment" ? "primary" : "outline"}
            >
              Comment
            </Button>
            <Button
              onClick={() => onKindChange("analyst_note")}
              size="sm"
              variant={entryKind === "analyst_note" ? "primary" : "outline"}
            >
              Analyst note
            </Button>
          </div>
          <textarea
            className="min-h-24 w-full rounded-xl ie-outline bg-background p-3 text-sm"
            onChange={(event) => onEntryChange(event.target.value)}
            placeholder="Human-authored context. This never becomes source evidence."
            value={entry}
          />
          <Button disabled={!entry.trim() || pending === "entry"} onClick={onAdd} size="sm">
            Add {entryKind === "comment" ? "comment" : "note"}
          </Button>
        </div>
      ) : null}
      <div className="mt-4 space-y-2">
        {workspace.entries.map((item) => (
          <article className="rounded-xl border border-border/65 p-3" key={item.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{item.authorLabel}</strong>
              <StatusLabel tone="neutral">{item.kind.replaceAll("_", " ")}</StatusLabel>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{item.body}</p>
            <time className="mt-2 block text-xs text-muted-foreground">
              {formatTimestamp(item.createdAt)}
            </time>
          </article>
        ))}
        {!workspace.entries.length ? (
          <DataState compact state="observed-zero" title="0 analyst notes" description="No analyst context has been added to this incident case." />
        ) : null}
      </div>
    </section>
  );
}

export function CaseLineagePanel({ workspace }: { workspace: IncidentCaseWorkspace }) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card/35 p-4">
      <p className="soc-compact-eyebrow">Case membership & lineage</p>
      <h3 className="mt-1 font-semibold">Related incidents</h3>
      <div className="mt-3 space-y-2">
        {workspace.members.map((member) => (
          <div className="rounded-xl border border-border/65 p-3" key={member.incidentId}>
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm">{member.incidentId}</strong>
              <StatusLabel tone="neutral">{member.relation}</StatusLabel>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{member.title}</p>
          </div>
        ))}
        {workspace.relations.map((relation) => (
          <div className="rounded-xl border border-border/65 p-3" key={relation.id}>
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm">{relation.peerCaseId}</strong>
              <StatusLabel tone="info">{relation.relation.replaceAll("_", " ")}</StatusLabel>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {relation.peerTitle} · {relation.reason}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
