import "server-only";

import { toJsonValue } from "@/lib/json-value";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { applyEmployeeRemoteTransition } from "@/services/remote-support-state-machine";
import type { AgentIdentity } from "@/types/agent-control-plane";
import type { RemoteSupportAccessLevel, RemoteSupportAuditEntry, RemoteSupportSession } from "@/types/support";
import type { EntityScope } from "@/types/tenancy";

function sessionFrom(row: { record: unknown }) {
  return row.record as RemoteSupportSession;
}

function trustedEmployeeActionTime(observedAt: string) {
  const observedMs = Date.parse(observedAt);
  const serverMs = Date.now();
  if (!Number.isFinite(observedMs) || Math.abs(observedMs - serverMs) > 10 * 60_000) {
    throw new Error("Remote-support employee action timestamp is outside the accepted clock-skew window.");
  }
  return { serverMs, serverObservedAt: new Date(serverMs).toISOString() };
}

async function bumpRevision(tx: Sql, scope: EntityScope, agentId: string) {
  await tx`
    insert into agent_support_revisions (tenant_id, organization_id, environment_id, agent_id, revision, updated_at)
    values (${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${agentId}, 1, now())
    on conflict (tenant_id, agent_id) do update set revision=agent_support_revisions.revision+1, updated_at=now()
  `;
}

function auditEntry(
  scope: EntityScope,
  session: RemoteSupportSession,
  eventType: string,
  actor: string,
  summary: string,
  observedAt: string,
  accessLevel?: RemoteSupportAccessLevel,
): RemoteSupportAuditEntry {
  return {
    ...scope,
    id: `RSA_${randomUUID().replaceAll("-", "")}`,
    sessionId: session.id,
    eventType,
    actor,
    observedAt,
    summary,
    accessLevel,
  };
}

async function persistRemoteAudit(tx: Sql, entry: RemoteSupportAuditEntry) {
  await tx`
    insert into remote_support_audit_entries (id,tenant_id,organization_id,environment_id,session_id,event,actor,detail,access_level,record,observed_at)
    values (${entry.id},${entry.tenantId},${entry.organizationId},${entry.environmentId},${entry.sessionId},${entry.eventType},${entry.actor},${entry.summary},${entry.accessLevel ?? null},${tx.json(entry)},${entry.observedAt})
  `;
}
export async function employeeRemoteSupportAction(
  identity: AgentIdentity,
  sessionId: string,
  action: string,
  accessLevel: RemoteSupportAccessLevel | undefined,
  observedAt: string,
  correlationId: string,
) {
  const { serverMs, serverObservedAt } = trustedEmployeeActionTime(observedAt);
  const sql = getPostgresClient();
  const outcome = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<{ record: unknown }[]>`
      select record from remote_support_sessions
      where id=${sessionId} and agent_id=${identity.agentId}
      limit 1 for update
    `;
    if (!rows[0]) throw new Error("Remote support session was not found for this Agent.");
    const current = sessionFrom(rows[0]);
    const transition = applyEmployeeRemoteTransition(
      current,
      action as Parameters<typeof applyEmployeeRemoteTransition>[1],
      new Date(serverMs),
    );

    if (
      accessLevel &&
      ["allow_view", "allow_control", "allow_elevation"].includes(action) &&
      transition.session.accessLevel !== accessLevel
    ) {
      throw new Error("Remote-support access level does not match the requested employee action.");
    }
    if (transition.idempotent) return transition;

    let next = transition.session;
    const entry = auditEntry(
      identity,
      next,
      transition.eventType,
      "Employee",
      transition.summary,
      serverObservedAt,
      next.accessLevel,
    );
    next = { ...next, auditEntries: [...current.auditEntries, entry] };
    await tx`
      update remote_support_sessions set
        state=${next.state},
        access_level=${next.accessLevel},
        pending_request=${next.pendingRequest ? tx.json(next.pendingRequest) : null},
        consented_at=${next.consentedAt ?? null},
        started_at=${next.startedAt ?? null},
        paused_at=${next.pausedAt ?? null},
        ended_at=${next.endedAt ?? null},
        elevation_expires_at=${next.elevationExpiresAt ?? null},
        record=${tx.json(toJsonValue(next))},
        transition_revision=transition_revision+1,
        updated_at=${serverObservedAt}
      where id=${sessionId}
    `;
    await persistRemoteAudit(tx, entry);
    if (["paused", "ended", "declined", "expired", "failed"].includes(next.state)) {
      await tx`delete from remote_support_live_frames where session_id=${sessionId}`;
      await tx`delete from remote_support_provider_events where session_id=${sessionId} and kind='input'`;
      await tx`update remote_support_provider_events set state='cancelled' where session_id=${sessionId} and kind='it_action' and state in ('pending','delivered')`;
    }
    await bumpRevision(tx, identity, identity.agentId);
    return { ...transition, session: next };
  });
  if (!outcome.idempotent) {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: `remote_support.${action}.employee`,
      actorId: identity.agentId,
      actorType: "collector",
      targetId: outcome.session.id,
      correlationId,
      outcome: action === "decline" ? "failure" : "success",
      details: {
        accessLevel: outcome.session.accessLevel,
        providerState: outcome.session.providerState,
        visibleBanner: outcome.session.visibleSessionBanner,
        agentObservedAt: observedAt,
        serverObservedAt,
      },
    });
  }
  return outcome.session;
}
