"use client";

import { Fingerprint, LockKeyhole, RefreshCw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { previewIamAdminAssignment, revokeIamAdminSession } from "@/services/iam/iam-admin.client";
import type { IamAdminSession, IamAdminSnapshot, IamAssignmentPreview } from "@/types/iam-admin";
import { AssignmentTable } from "./iam-admin-user-detail";
import { Empty, Pane, PaneHeader, scopeLabel, stateTone, Table, when } from "./iam-admin-shared";

export function Assignments({ snapshot, canManageAccess }: { snapshot: IamAdminSnapshot; canManageAccess: boolean }) {
  return (
    <div className="mt-4 grid gap-4">
      <Pane>
        <PaneHeader
          title="Authority ledger"
          detail="Every assignment retains subject, role, scope, grantor, reason, effective window and optimistic version."
        />
        {snapshot.assignments.length ? (
          <AssignmentTable assignments={snapshot.assignments} />
        ) : (
          <Empty>No role assignment is recorded.</Empty>
        )}
      </Pane>
      <AssignmentPreviewPanel canManageAccess={canManageAccess} snapshot={snapshot} />
    </div>
  );
}

export function AssignmentPreviewPanel({
  snapshot,
  canManageAccess,
}: {
  snapshot: IamAdminSnapshot;
  canManageAccess: boolean;
}) {
  const principals = [...snapshot.principals, ...snapshot.breakGlassPrincipals];
  const [subjectType, setSubjectType] = useState<"PRINCIPAL" | "GROUP">("PRINCIPAL");
  const subjects =
    subjectType === "PRINCIPAL"
      ? principals.map((principal) => ({ id: principal.id, label: principal.displayName }))
      : snapshot.groups.map((group) => ({ id: group.id, label: group.displayName }));
  const [subjectId, setSubjectId] = useState(principals[0]?.id ?? "");
  const [roleId, setRoleId] = useState(
    snapshot.roles.find((role) => role.assignable && !role.compatibilityLegacyRole)?.id ?? snapshot.roles[0]?.id ?? "",
  );
  const [preview, setPreview] = useState<IamAssignmentPreview | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setPreview(null);
    const result = await previewIamAdminAssignment({
      subjectType,
      subjectId,
      roleId,
      scopeType: "ENVIRONMENT",
      organizationId: snapshot.scope.organizationId,
      environmentId: snapshot.scope.environmentId,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setPreview(result.data);
  }
  return (
    <Pane>
      <PaneHeader
        title="Proposed assignment review"
        detail="Impact is computed by the backend against current authority. The client does not approximate effective permissions."
      />
      <form
        className="grid gap-3 border-b border-border/60 p-4 md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
        onSubmit={submit}
      >
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">Subject type</span>
          <select
            className="h-10 border border-border bg-background px-2"
            onChange={(event) => {
              const next = event.target.value as "PRINCIPAL" | "GROUP";
              setSubjectType(next);
              setSubjectId(next === "PRINCIPAL" ? (principals[0]?.id ?? "") : (snapshot.groups[0]?.id ?? ""));
              setPreview(null);
            }}
            value={subjectType}
          >
            <option>PRINCIPAL</option>
            <option>GROUP</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">Subject</span>
          <select
            className="h-10 border border-border bg-background px-2"
            onChange={(event) => setSubjectId(event.target.value)}
            value={subjectId}
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">Role</span>
          <select
            className="h-10 border border-border bg-background px-2"
            onChange={(event) => setRoleId(event.target.value)}
            value={roleId}
          >
            {snapshot.roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
                {role.compatibilityLegacyRole ? " (migration only)" : ""}
              </option>
            ))}
          </select>
        </label>
        <Button className="self-end" disabled={busy || !subjectId || !roleId || !canManageAccess} type="submit">
          <Fingerprint />
          {busy ? "Evaluating" : "Review impact"}
        </Button>
      </form>
      {!canManageAccess ? (
        <p className="p-4 text-xs text-warning">`access.manage` is required for backend impact preview.</p>
      ) : null}
      {message ? <p className="p-4 text-sm text-danger">{message}</p> : null}
      {preview ? (
        <div className="grid gap-px bg-border/50 lg:grid-cols-[1fr_1fr_1fr]">
          <article className="bg-background p-4">
            <span className="text-xs text-muted-foreground">Proposed grant</span>
            <strong className="mt-1 block">{preview.role.label}</strong>
            <p className="mt-2 text-xs text-muted-foreground">
              {preview.subject.label} · {preview.scope.type}{" "}
              {preview.scope.environmentId ?? preview.scope.organizationId ?? "tenant"}
            </p>
            <p className="mt-2 text-xs">Sessions affected: {preview.affectedSessionCount}</p>
          </article>
          <article className="bg-background p-4">
            <span className="text-xs text-muted-foreground">Authority diff</span>
            <strong className="mt-1 block">+{preview.permissionsAdded.length} permissions</strong>
            <p className="mt-2 text-xs">{preview.privilegedAdditions.length} privileged additions</p>
            <p className="mt-1 text-xs">Scope expansion: {preview.scopeExpanded ? "Yes" : "No"}</p>
            <p className="mt-1 text-xs">Self escalation: {preview.selfEscalation ? "Blocked" : "No"}</p>
          </article>
          <article className="bg-background p-4">
            <span className="text-xs text-muted-foreground">Commit decision</span>
            <StatusLabel tone="warning">UNAVAILABLE</StatusLabel>
            <ul className="mt-3 grid gap-2 text-xs text-muted-foreground">
              {preview.blockingReasons.map((reason) => (
                <li className="flex gap-2" key={reason}>
                  <X className="mt-0.5 size-3.5 shrink-0 text-warning" />
                  {reason}
                </li>
              ))}
            </ul>
          </article>
        </div>
      ) : null}
    </Pane>
  );
}

export function Sessions({ snapshot, canManageAccess }: { snapshot: IamAdminSnapshot; canManageAccess: boolean }) {
  return (
    <Pane className="mt-4">
      <PaneHeader
        title="Sessions"
        detail="Safe authentication facts and authority binding only. Tokens and digests are never returned."
      />
      <Table<IamAdminSession>
        columns={[
          {
            key: "user",
            header: "User",
            priority: "primary",
            cell: (session) => (
              <>
                <strong>{session.userName}</strong>
                <span className="block text-xs text-muted-foreground">{session.id}</span>
              </>
            ),
          },
          {
            key: "authentication",
            header: "Authentication",
            cell: (session) => (
              <>
                {session.authenticationMethod}
                <span className="block text-xs text-muted-foreground">
                  MFA {session.mfaAuthenticated ? "verified" : "not asserted"}
                  {session.stepUpPurpose ? ` · ${session.stepUpPurpose}` : ""}
                </span>
              </>
            ),
          },
          {
            key: "scope",
            header: "Scope",
            cell: (session) => (
              <>
                {session.scope.organizationId}
                <span className="block text-xs text-muted-foreground">{session.scope.environmentId}</span>
              </>
            ),
          },
          {
            key: "activity",
            header: "Activity / expiry",
            cell: (session) => (
              <>
                {when(session.lastSeenAt)}
                <span className="block text-xs text-muted-foreground">Expires {when(session.expiresAt)}</span>
              </>
            ),
          },
          {
            key: "revision",
            header: "Authority revision",
            cell: (session) => (
              <>
                {session.boundAuthorityRevision ?? "Legacy"}
                <span className="block text-xs text-muted-foreground">
                  Current {session.currentAuthorityRevision ?? "unbound"}
                </span>
              </>
            ),
          },
          {
            key: "state",
            header: "State",
            cell: (session) => (
              <>
                <StatusLabel tone={stateTone(session.state)}>{session.state}</StatusLabel>
                {session.staleReason ? <span className="block text-xs text-warning">{session.staleReason}</span> : null}
              </>
            ),
          },
          {
            key: "action",
            header: "Action",
            cell: (session) => <SessionRevokeAction canManage={canManageAccess} session={session} />,
          },
        ]}
        empty="No retained sessions are present."
        getRowKey={(session) => session.id}
        label="Governed sessions"
        rows={snapshot.sessions}
      />
    </Pane>
  );
}

export function SessionRevokeAction({ session, canManage }: { session: IamAdminSession; canManage: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!["CURRENT", "STALE"].includes(session.state))
    return <span className="text-xs text-muted-foreground">No action</span>;
  if (!canManage) return <span className="text-xs text-muted-foreground">Requires access.manage</span>;
  async function revoke() {
    setBusy(true);
    setMessage(null);
    const result = await revokeIamAdminSession(session.id, reason);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setOpen(false);
    router.refresh();
  }
  if (!open)
    return (
      <Button
        aria-label={`Revoke session for ${session.userName}`}
        onClick={() => setOpen(true)}
        size="sm"
        variant="danger"
      >
        <LockKeyhole />
        Revoke
      </Button>
    );
  return (
    <div className="min-w-72 border border-danger/30 bg-danger/[.04] p-3">
      <strong className="text-xs">Revoke this session</strong>
      <p className="mt-1 text-xs text-muted-foreground">
        {session.userName} · {session.scope.environmentId} · current authority state {session.state}
      </p>
      <textarea
        aria-label="Revocation reason"
        className="mt-2 min-h-16 w-full border border-border bg-background p-2 text-xs"
        onChange={(event) => setReason(event.target.value)}
        placeholder="Operational reason, at least 12 characters"
        value={reason}
      />
      <div className="mt-2 flex gap-2">
        <Button disabled={busy || reason.trim().length < 12} onClick={revoke} size="sm" variant="danger">
          <LockKeyhole />
          {busy ? "Revoking" : "Confirm revoke"}
        </Button>
        <Button aria-label="Cancel revocation" onClick={() => setOpen(false)} size="icon-sm" variant="ghost">
          <X />
        </Button>
      </div>
      {message ? <p className="mt-2 text-xs text-danger">{message}</p> : null}
    </div>
  );
}
