"use client";

import { CheckCircle2, Split } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { DataState } from "@/components/ui/data-state";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { INCIDENT_CASE_PHASES } from "@/config/incident-case-lifecycle";
import { IncidentCaseActionDrawer } from "@/features/incidents/components/incident-case-action-drawer";
import type { IncidentCaseDrawerAction } from "@/features/incidents/components/incident-case-action.types";
import {
  CaseLineagePanel,
  CollaboratorPanel,
  InvestigationContextPanel,
} from "@/features/incidents/components/incident-case-context-panels";
import {
  CaseActivityTrail,
  DecisionRegister,
  EvidenceBookmarkPanel,
} from "@/features/incidents/components/incident-case-primary-panels";
import { requestIncidentCaseAction } from "@/services/incident-case.client";
import type { IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident } from "@/types/incident";

function slaTone(state: IncidentCaseWorkspace["sla"]["state"]) {
  if (state === "breached") return "danger" as const;
  if (state === "at_risk") return "warning" as const;
  if (state === "within") return "success" as const;
  return "neutral" as const;
}

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString();
}

export function IncidentCaseWorkspacePanel({
  incident,
  workspace,
  relatedIncidents,
  canManage,
}: {
  incident: Incident;
  workspace: IncidentCaseWorkspace | null;
  relatedIncidents: Incident[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [drawer, setDrawer] = useState<IncidentCaseDrawerAction | null>(null);
  const [entryKind, setEntryKind] = useState<"comment" | "analyst_note">("comment");
  const [entry, setEntry] = useState("");
  const [collaboratorId, setCollaboratorId] = useState("");
  const [collaboratorRole, setCollaboratorRole] = useState<"contributor" | "observer">("contributor");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const bookmarks = useMemo(
    () => new Set(workspace?.bookmarks.map((item) => item.evidenceId) ?? []),
    [workspace?.bookmarks],
  );

  if (!workspace) {
    return (
      <DataState
        description="The incident case schema must be ready before ownership, evidence decisions and completion records can be used."
        state="not-configured"
        title="Case management is not initialized"
      />
    );
  }

  const record = workspace.case;
  const phaseIndex = INCIDENT_CASE_PHASES.indexOf(record.phase);
  const owner = workspace.availableCollaborators.find((user) => user.id === record.ownerId);

  async function mutate(label: string, work: () => Promise<unknown>) {
    setPending(label);
    setError("");
    try {
      await work();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Case operation failed.");
    } finally {
      setPending("");
    }
  }

  async function addEntry() {
    if (!entry.trim()) return;
    await mutate("entry", async () => {
      await requestIncidentCaseAction(incident.id, {
        action: "add-entry",
        kind: entryKind,
        body: entry.trim(),
      });
      setEntry("");
    });
  }

  async function addCollaborator() {
    if (!collaboratorId) return;
    await mutate("collaborator", async () => {
      await requestIncidentCaseAction(incident.id, {
        action: "add-collaborator",
        expectedVersion: record.version,
        userId: collaboratorId,
        role: collaboratorRole,
        reason: "Added from the incident case workspace.",
      });
      setCollaboratorId("");
    });
  }

  async function toggleBookmark(evidenceId: string) {
    const active = bookmarks.has(evidenceId);
    await mutate(`bookmark-${evidenceId}`, () => requestIncidentCaseAction(
      incident.id,
      active
        ? { action: "remove-bookmark", evidenceId }
        : { action: "bookmark-evidence", evidenceId },
    ));
  }

  return (
    <div className="incident-case-workspace space-y-5">
      <section className="rounded-2xl border border-border/70 bg-card/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="soc-compact-eyebrow">Case operating record · v{record.version}</p>
            <h2 className="mt-1 text-xl font-semibold">{record.id}</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              Operational ownership, decisions and case-completion metadata sit above source evidence.
              Case records never replace telemetry or provider receipts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusLabel
              tone={record.state === "open" ? "info" : record.state === "closed" ? "success" : "neutral"}
            >
              {record.state}
            </StatusLabel>
            <StatusLabel tone={slaTone(workspace.sla.state)}>
              SLA {workspace.sla.state.replaceAll("_", " ")}
            </StatusLabel>
          </div>
        </div>

        <ol className="mt-5 grid gap-2 sm:grid-cols-4 xl:grid-cols-7" aria-label="Case lifecycle">
          {INCIDENT_CASE_PHASES.map((phase, index) => {
            const stateClass = index < phaseIndex
              ? "border-success/25 bg-success/[0.04]"
              : index === phaseIndex
                ? "border-info/35 bg-info/[0.06]"
                : "border-border/65 bg-muted/15 text-muted-foreground";
            return (
              <li className={`rounded-xl border px-3 py-2 text-xs ${stateClass}`} key={phase}>
                <span className="flex items-center gap-1.5 font-semibold capitalize">
                  {index < phaseIndex
                    ? <CheckCircle2 className="size-3.5 text-success" />
                    : <span className="size-2 rounded-full bg-current opacity-50" />}
                  {phase}
                </span>
              </li>
            );
          })}
        </ol>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-xl border border-border/65 p-3">
            <dt className="text-xs uppercase text-muted-foreground">Owner</dt>
            <dd className="mt-1 text-sm font-semibold">{owner?.name ?? record.ownerId ?? "Unassigned"}</dd>
          </div>
          <div className="rounded-xl border border-border/65 p-3">
            <dt className="text-xs uppercase text-muted-foreground">Severity</dt>
            <dd className="mt-1 text-sm font-semibold capitalize">{record.severity}</dd>
          </div>
          <div className="rounded-xl border border-border/65 p-3">
            <dt className="text-xs uppercase text-muted-foreground">Containment</dt>
            <dd className="mt-1 text-sm font-semibold capitalize">
              {record.containmentState.replaceAll("_", " ")}
            </dd>
          </div>
          <div className="rounded-xl border border-border/65 p-3">
            <dt className="text-xs uppercase text-muted-foreground">SLA due</dt>
            <dd className="mt-1 text-sm font-semibold">{formatTimestamp(workspace.sla.dueAt)}</dd>
            <span className="text-xs text-muted-foreground">
              {workspace.sla.state === "stopped"
                ? `${workspace.sla.elapsedMinutes} min elapsed`
                : `${workspace.sla.remainingMinutes} min remaining`}
            </span>
          </div>
          <div className="rounded-xl border border-border/65 p-3">
            <dt className="text-xs uppercase text-muted-foreground">Members</dt>
            <dd className="mt-1 text-sm font-semibold">{workspace.members.length} incident(s)</dd>
          </div>
        </dl>

        {canManage && record.state === "open" ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => setDrawer("update")} size="sm" variant="outline">Update case</Button>
            <Button onClick={() => setDrawer("decision")} size="sm" variant="outline">Record decision</Button>
            <Button onClick={() => setDrawer("containment")} size="sm" variant="outline">Containment</Button>
            <Button onClick={() => setDrawer("relate")} size="sm" variant="outline">Relate</Button>
            <Button onClick={() => setDrawer("merge")} size="sm" variant="outline">Merge</Button>
            {workspace.members.length > 1 ? (
              <Button onClick={() => setDrawer("split")} size="sm" variant="outline">
                <Split /> Split
              </Button>
            ) : null}
            <Button onClick={() => setDrawer("closure")} size="sm" variant="danger">Close case</Button>
          </div>
        ) : null}
      </section>

      {error ? (
        <p className="rounded-xl border border-danger/25 bg-danger/[0.05] p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.65fr)]">
        <div className="space-y-5">
          <DecisionRegister workspace={workspace} />
          <CaseActivityTrail workspace={workspace} />
          <EvidenceBookmarkPanel
            bookmarks={bookmarks}
            canManage={canManage}
            incident={incident}
            onToggle={toggleBookmark}
            pending={pending}
          />
        </div>
        <div className="space-y-5">
          <CollaboratorPanel
            canManage={canManage}
            collaboratorId={collaboratorId}
            collaboratorRole={collaboratorRole}
            onAdd={addCollaborator}
            onRoleChange={setCollaboratorRole}
            onUserChange={setCollaboratorId}
            open={record.state === "open"}
            pending={pending}
            workspace={workspace}
          />
          <InvestigationContextPanel
            canManage={canManage}
            entry={entry}
            entryKind={entryKind}
            onAdd={addEntry}
            onEntryChange={setEntry}
            onKindChange={setEntryKind}
            open={record.state === "open"}
            pending={pending}
            workspace={workspace}
          />
          <CaseLineagePanel workspace={workspace} />
        </div>
      </div>

      {drawer ? (
        <IncidentCaseActionDrawer
          action={drawer}
          incident={incident}
          onClose={() => setDrawer(null)}
          onComplete={() => router.refresh()}
          relatedIncidents={relatedIncidents}
          workspace={workspace}
        />
      ) : null}
    </div>
  );
}
