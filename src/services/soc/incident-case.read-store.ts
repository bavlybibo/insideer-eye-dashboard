import "server-only";

import type { Sql } from "postgres";

import type {
  IncidentCaseActivity,
  IncidentCaseCollaborator,
  IncidentCaseDecision,
  IncidentCaseEntry,
  IncidentCaseMember,
  IncidentCaseRelation,
  IncidentEvidenceBookmark,
} from "@/types/incident-case";
import type { IncidentSeverity } from "@/types/incident";
import type { EntityScope } from "@/types/tenancy";

function iso(value: unknown) {
  return new Date(String(value)).toISOString();
}

export async function loadMembersTx(
  sql: Sql,
  scope: EntityScope,
  caseId: string,
): Promise<IncidentCaseMember[]> {
  const rows = await sql<Record<string, unknown>[]>`
    select
      m.incident_id, m.relation, m.added_by, m.added_at,
      i.status, i.severity, i.record ->> 'title' as title
    from incident_case_incidents m
    join insider_incidents i
      on i.tenant_id=m.tenant_id
     and i.organization_id=m.organization_id
     and i.environment_id=m.environment_id
     and i.id=m.incident_id
    where m.tenant_id=${scope.tenantId}
      and m.organization_id=${scope.organizationId}
      and m.environment_id=${scope.environmentId}
      and m.case_id=${caseId}
    order by m.added_at
  `;
  return rows.map((row) => ({
    incidentId: String(row.incident_id),
    relation: String(row.relation) as IncidentCaseMember["relation"],
    title: String(row.title ?? row.incident_id),
    severity: String(row.severity) as IncidentSeverity,
    status: String(row.status),
    addedBy: String(row.added_by),
    addedAt: iso(row.added_at),
  }));
}

export async function loadCaseCollectionsTx(sql: Sql, scope: EntityScope, caseId: string) {
  const [
    collaboratorRows,
    entryRows,
    bookmarkRows,
    decisionRows,
    relationRows,
    activityRows,
  ] = await Promise.all([
    sql<Record<string, unknown>[]>`
      select c.*, u.display_name, u.email
      from incident_case_collaborators c
      join iam_users u
        on u.id=c.user_id
       and u.tenant_id=c.tenant_id
       and u.organization_id=c.organization_id
       and u.environment_id=c.environment_id
      where c.tenant_id=${scope.tenantId}
        and c.organization_id=${scope.organizationId}
        and c.environment_id=${scope.environmentId}
        and c.case_id=${caseId}
      order by c.added_at
      limit 250
    `,
    sql<Record<string, unknown>[]>`
      select * from incident_case_entries
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and case_id=${caseId}
      order by created_at desc
      limit 250
    `,
    sql<Record<string, unknown>[]>`
      select * from incident_case_evidence_bookmarks
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and case_id=${caseId}
      order by bookmarked_at desc
      limit 500
    `,
    sql<{ record: IncidentCaseDecision }[]>`
      select record from incident_case_decisions
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and case_id=${caseId}
      order by occurred_at desc
      limit 250
    `,
    sql<Record<string, unknown>[]>`
      select
        r.*,
        case when r.source_case_id=${caseId} then r.target_case_id else r.source_case_id end as peer_case_id,
        p.title as peer_title,
        p.state as peer_state
      from incident_case_relations r
      join incident_cases p
        on p.id=(case when r.source_case_id=${caseId} then r.target_case_id else r.source_case_id end)
       and p.tenant_id=r.tenant_id
       and p.organization_id=r.organization_id
       and p.environment_id=r.environment_id
      where r.tenant_id=${scope.tenantId}
        and r.organization_id=${scope.organizationId}
        and r.environment_id=${scope.environmentId}
        and (r.source_case_id=${caseId} or r.target_case_id=${caseId})
      order by r.created_at desc
      limit 250
    `,
    sql<Record<string, unknown>[]>`
      select * from incident_case_activity
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and case_id=${caseId}
      order by occurred_at desc
      limit 400
    `,
  ]);

  const collaborators: IncidentCaseCollaborator[] = collaboratorRows.map((row) => ({
    userId: String(row.user_id),
    displayName: String(row.display_name),
    email: String(row.email),
    role: String(row.role) as IncidentCaseCollaborator["role"],
    addedBy: String(row.added_by),
    addedAt: iso(row.added_at),
  }));
  const entries: IncidentCaseEntry[] = entryRows.map((row) => ({
    id: String(row.id),
    kind: String(row.kind) as IncidentCaseEntry["kind"],
    body: String(row.body),
    authorId: String(row.author_id),
    authorLabel: String(row.author_label),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }));
  const bookmarks: IncidentEvidenceBookmark[] = bookmarkRows.map((row) => ({
    evidenceId: String(row.evidence_id),
    note: row.note ? String(row.note) : undefined,
    bookmarkedBy: String(row.bookmarked_by),
    bookmarkedAt: iso(row.bookmarked_at),
  }));
  const relations: IncidentCaseRelation[] = relationRows.map((row) => ({
    id: String(row.id),
    sourceCaseId: String(row.source_case_id),
    targetCaseId: String(row.target_case_id),
    relation: String(row.relation) as IncidentCaseRelation["relation"],
    reason: String(row.reason),
    createdBy: String(row.created_by),
    createdAt: iso(row.created_at),
    peerCaseId: String(row.peer_case_id),
    peerTitle: String(row.peer_title),
    peerState: String(row.peer_state) as IncidentCaseRelation["peerState"],
  }));
  const activity: IncidentCaseActivity[] = activityRows.map((row) => ({
    id: String(row.id),
    eventType: String(row.event_type),
    actorId: String(row.actor_id),
    actorLabel: String(row.actor_label),
    what: String(row.what),
    why: String(row.why),
    evidenceIds: Array.isArray(row.evidence_ids) ? row.evidence_ids.map(String) : [],
    metadata: row.metadata && typeof row.metadata === "object"
      ? row.metadata as Record<string, unknown>
      : {},
    occurredAt: iso(row.occurred_at),
  }));

  return {
    collaborators,
    entries,
    bookmarks,
    decisions: decisionRows.map((row) => row.record),
    relations,
    activity,
  };
}

