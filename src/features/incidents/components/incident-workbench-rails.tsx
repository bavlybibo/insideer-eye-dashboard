import { FileSearch, Network, ShieldAlert, Target, UserRound } from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IncidentClosureReadiness } from "@/features/incidents/components/incident-investigation-room";
import { ResponseLifecycle } from "@/features/incidents/components/incident-signature-sections";
import { cn } from "@/lib/utils";
import type { IncidentCaseWorkspace } from "@/types/incident-case";
import type { Incident, IncidentAction, IncidentEntity } from "@/types/incident";

export type RelatedIdentity = {
  id: string;
  name: string;
  email: string;
  authority: "iam" | "endpoint_only";
  linkState: "linked" | "unlinked" | "review";
};

export function IncidentQueueRail({ incident, related }: { incident: Incident; related: Incident[] }) {
  const items = [incident, ...related.filter((item) => item.id !== incident.id)].slice(0, 12);
  return (
    <aside className="soc-workbench-queue" aria-label="Incident queue">
      <div className="soc-workbench-rail-title">
        <span>
          <ShieldAlert className="size-4" /> Incident queue
        </span>
        <StatusLabel tone="info">{items.length}</StatusLabel>
      </div>
      <div className="soc-workbench-queue-list">
        {items.map((item) => (
          <Link
            aria-current={item.id === incident.id ? "page" : undefined}
            className={cn("soc-workbench-queue-row", item.id === incident.id && "is-active")}
            href={`/incidents/${encodeURIComponent(item.id)}`}
            key={item.id}
          >
            <span className={cn("soc-workbench-severity-dot", `is-${item.severity}`)} />
            <span className="min-w-0 flex-1">
              <strong>{item.id}</strong>
              <span>{item.title}</span>
              <small>
                {item.assignee} · {item.updatedAt}
              </small>
            </span>
          </Link>
        ))}
      </div>
      <div className="soc-workbench-rail-title mt-3">
        <span>
          <FileSearch className="size-4" /> Evidence
        </span>
        <span>{incident.evidence.length}</span>
      </div>
      <div className="soc-workbench-evidence-list">
        {incident.evidence.slice(0, 6).map((item) => (
          <div key={item.id}>
            <strong>{item.title}</strong>
            <span>{item.source}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export function IncidentContextRail({
  incident,
  canManage,
  onEntity,
  onAction,
  canContactEmployee,
  relatedIdentity,
  caseWorkspace,
  onOpenCase,
}: {
  incident: Incident;
  canManage: boolean;
  canContactEmployee: boolean;
  relatedIdentity?: RelatedIdentity;
  caseWorkspace?: IncidentCaseWorkspace | null;
  onEntity: (entity: IncidentEntity) => void;
  onAction: (action: IncidentAction) => void;
  onOpenCase: () => void;
}) {
  const latestAction = incident.responseActions?.at(-1);
  return (
    <aside className="soc-workbench-context" aria-label="Incident context and actions">
      <section>
        <div className="soc-workbench-rail-title">
          <span>
            <Target className="size-4" /> Context
          </span>
          <span>{incident.entities.length}</span>
        </div>
        {relatedIdentity ? (
          <div className="mb-3 rounded-xl border border-border/70 bg-card/60 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <Link
                className="font-semibold text-primary hover:underline"
                href={`/users/${encodeURIComponent(relatedIdentity.id)}`}
              >
                {relatedIdentity.name}
              </Link>
              <StatusLabel tone={relatedIdentity.authority === "iam" ? "success" : "warning"}>
                {relatedIdentity.authority === "iam" ? "IAM authoritative" : "Endpoint observed"}
              </StatusLabel>
            </div>
            <p className="mt-1 text-muted-foreground">
              {relatedIdentity.email} · {relatedIdentity.linkState}
            </p>
          </div>
        ) : null}
        <div className="soc-entity-chip-list">
          {incident.entities.map((entity) => (
            <button onClick={() => onEntity(entity)} type="button" key={entity.id}>
              {entity.type === "user" ? <UserRound /> : entity.type === "domain" ? <Network /> : <Target />}
              <span>
                <strong>{entity.name}</strong>
                <small>
                  {entity.type} · {entity.riskLevel}
                </small>
              </span>
            </button>
          ))}
          {!incident.entities.length ? <p className="soc-workbench-empty">No attributed entities.</p> : null}
        </div>
      </section>

      <section>
        <div className="soc-workbench-rail-title">
          <span>
            <ShieldAlert className="size-4" /> Decision
          </span>
          <StatusLabel tone={incident.confidence >= 80 ? "success" : "warning"}>{incident.confidence}%</StatusLabel>
        </div>
        <p className="soc-workbench-decision">{incident.decisionNeeded}</p>
        <dl className="soc-workbench-facts">
          <div>
            <dt>Owner</dt>
            <dd>{incident.assignee}</dd>
          </div>
          <div>
            <dt>Impact</dt>
            <dd>{incident.businessImpact}</dd>
          </div>
          <div>
            <dt>Scope</dt>
            <dd>
              {incident.affectedDevices} devices · {incident.affectedUsers} users
            </dd>
          </div>
          <div>
            <dt>Approval</dt>
            <dd>{incident.recommendations.some((item) => item.requiresApproval) ? "Required" : "Review only"}</dd>
          </div>
          {caseWorkspace ? (
            <div>
              <dt>Case phase</dt>
              <dd>{caseWorkspace.case.phase}</dd>
            </div>
          ) : null}
          {caseWorkspace ? (
            <div>
              <dt>Case SLA</dt>
              <dd>{caseWorkspace.sla.state.replaceAll("_", " ")}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section>
        <div className="soc-workbench-rail-title">
          <span>Governed response</span>
          <StatusLabel tone={latestAction?.state === "verified" ? "success" : "info"}>
            {latestAction?.state?.replaceAll("_", " ") ?? "No action"}
          </StatusLabel>
        </div>
        <ResponseLifecycle action={latestAction} />
        {canContactEmployee ? (
          <Button asChild className="mt-3 w-full" size="sm" variant="outline">
            <Link
              href={`/support?incident=${encodeURIComponent(incident.id)}${relatedIdentity ? `&user=${encodeURIComponent(relatedIdentity.id)}` : ""}`}
            >
              <UserRound /> Contact employee
            </Link>
          </Button>
        ) : null}
        {canManage ? (
          <div className="mt-3 grid gap-2">
            <Button onClick={onOpenCase} size="sm" variant="outline">
              Open case operations
            </Button>
            <Button onClick={() => onAction("collect-evidence")} size="sm" variant="outline">
              Collect evidence
            </Button>
            <p className="text-xs leading-5 text-muted-foreground">
              Investigation, containment and case-completion transitions are evidence-bound in the Case workspace.
            </p>
          </div>
        ) : (
          <p className="soc-workbench-empty mt-3">View-only scope.</p>
        )}
      </section>
      <IncidentClosureReadiness incident={incident} workspace={caseWorkspace} />
    </aside>
  );
}
