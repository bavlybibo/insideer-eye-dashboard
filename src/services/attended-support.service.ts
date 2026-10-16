import "server-only";

import { toJsonValue } from "@/lib/json-value";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { applyOperatorRemoteTransition } from "@/services/remote-support-state-machine";
import { transitionSupportTicket } from "@/services/support-ticket-governance.service";
import type { AgentIdentity } from "@/types/agent-control-plane";
import type {
  RemoteSupportAccessLevel,
  RemoteSupportAuditEntry,
  RemoteSupportSession,
  SupportTicket,
} from "@/types/support";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function id(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

function initials(name: string) {
  return (
    name
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "IT"
  );
}

function ticketFrom(row: { record: unknown }) {
  return row.record as SupportTicket;
}

function sessionFrom(row: { record: unknown }) {
  return row.record as RemoteSupportSession;
}

async function bumpRevision(tx: Sql, scope: EntityScope, agentId: string) {
  await tx`
    insert into agent_support_revisions (
      tenant_id, organization_id, environment_id, agent_id, revision, updated_at
    ) values (
      ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${agentId}, 1, now()
    )
    on conflict (tenant_id, agent_id) do update set
      revision=agent_support_revisions.revision+1,
      updated_at=now()
  `;
}

function auditEntry(
  scope: EntityScope,
  session: RemoteSupportSession,
  eventType: string,
  actor: string,
  summary: string,
  observedAt = new Date().toISOString(),
  accessLevel?: RemoteSupportAccessLevel,
): RemoteSupportAuditEntry {
  return {
    ...scope,
    id: id("RSA"),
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
    insert into remote_support_audit_entries (
      id,tenant_id,organization_id,environment_id,session_id,event,actor,detail,
      access_level,record,observed_at
    ) values (
      ${entry.id},${entry.tenantId},${entry.organizationId},${entry.environmentId},
      ${entry.sessionId},${entry.eventType},${entry.actor},${entry.summary},
      ${entry.accessLevel ?? null},${tx.json(entry)},${entry.observedAt}
    )
  `;
}

export async function createRemoteSupportSession(
  scope: EntityScope,
  actor: SessionUser,
  ticketId: string,
  reason: string,
  correlationId: string,
) {
  const sql = getPostgresClient();
  const session = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: unknown }[]>`
      select record from support_tickets where id=${ticketId} limit 1 for update
    `;
    if (!rows[0]) throw new Error("Support ticket was not found.");
    const ticket = ticketFrom(rows[0]);
    if (["resolved", "closed"].includes(ticket.state)) {
      throw new Error("Remote support cannot start for a resolved or closed support request.");
    }
    const activeRows = await tx<{ id: string }[]>`
      select id from remote_support_sessions
      where ticket_id=${ticketId}
        and state in ('requested','waiting_for_consent','active','paused')
      limit 1
    `;
    if (activeRows[0]) {
      throw new Error("An attended support session is already active or awaiting consent for this request.");
    }
    const now = new Date();
    const request = {
      kind: "start_view" as const,
      requestedLevel: "view_only" as const,
      requestedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 120_000).toISOString(),
      reason,
      requiresEmployeeConsent: true as const,
    };
    const technician = {
      technicianId: actor.id,
      displayName: actor.name,
      role: actor.roleLabel,
      organization: actor.organizationId,
      identityVerified: true,
      avatarInitials: initials(actor.name),
    };
    let next: RemoteSupportSession = {
      ...scope,
      id: `RS-${Date.now().toString().slice(-7)}-${Math.floor(Math.random() * 90 + 10)}`,
      ticketId: ticket.id,
      agentId: ticket.agentId,
      deviceId: ticket.deviceId,
      endpointUserKey: ticket.endpointUserKey,
      iamUserId: ticket.iamUserId,
      state: "waiting_for_consent",
      accessLevel: "view_only",
      technician,
      reason,
      createdAt: now.toISOString(),
      pendingRequest: request,
      employeeCanPause: true,
      employeeCanEnd: true,
      visibleSessionBanner: true,
      clipboardSharingEnabled: false,
      fileTransferEnabled: false,
      provider: "attended-session-provider-v1",
      providerState: "media_provider_pending",
      auditEntries: [],
    };
    const entry = auditEntry(
      scope,
      next,
      "session_requested",
      actor.name,
      "Verified technician requested an attended view-only session. Employee consent is required.",
      now.toISOString(),
      "view_only",
    );
    next = { ...next, auditEntries: [entry] };
    await tx`
      insert into remote_support_sessions (
        id,tenant_id,organization_id,environment_id,ticket_id,agent_id,device_id,
        endpoint_user_key,iam_user_id,state,access_level,technician,reason,pending_request,
        employee_can_pause,employee_can_end,visible_session_banner,clipboard_sharing_enabled,
        file_transfer_enabled,provider,provider_state,record,created_at,updated_at
      ) values (
        ${next.id},${next.tenantId},${next.organizationId},${next.environmentId},${next.ticketId},
        ${next.agentId},${next.deviceId},${next.endpointUserKey ?? null},${next.iamUserId ?? null},
        ${next.state},${next.accessLevel},${tx.json(next.technician)},${next.reason},
        ${tx.json(next.pendingRequest ?? null)},true,true,true,false,false,${next.provider},${next.providerState},
        ${tx.json(toJsonValue(next))},${next.createdAt},${next.createdAt}
      )
    `;
    await persistRemoteAudit(tx, entry);
    await bumpRevision(tx, scope, ticket.agentId);
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...scope,
    type: "remote_support.session.requested",
    actorId: actor.id,
    actorType: "user",
    targetId: session.id,
    correlationId,
    outcome: "pending",
    details: {
      ticketId,
      accessLevel: "view_only",
      technicianVerified: true,
      visibleBanner: true,
    },
  });
  return session;
}

export async function operatorRemoteSupportAction(
  scope: EntityScope,
  actor: SessionUser,
  sessionId: string,
  action: "request_control" | "request_elevation" | "end",
  reason: string,
  correlationId: string,
) {
  const sql = getPostgresClient();
  const outcome = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: unknown }[]>`
      select record from remote_support_sessions where id=${sessionId} limit 1 for update
    `;
    if (!rows[0]) throw new Error("Remote support session was not found.");
    const current = sessionFrom(rows[0]);
    const now = new Date();
    const transition = applyOperatorRemoteTransition(current, action, reason, now);
    if (transition.idempotent) return transition;

    let next = transition.session;
    const entry = auditEntry(
      scope,
      next,
      transition.eventType,
      actor.name,
      transition.summary,
      now.toISOString(),
      next.accessLevel,
    );
    next = { ...next, auditEntries: [...current.auditEntries, entry] };
    await tx`
      update remote_support_sessions set
        state=${next.state},
        access_level=${next.accessLevel},
        pending_request=${next.pendingRequest ? tx.json(next.pendingRequest) : null},
        ended_at=${next.endedAt ?? null},
        elevation_expires_at=${next.elevationExpiresAt ?? null},
        record=${tx.json(toJsonValue(next))},
        transition_revision=transition_revision+1,
        updated_at=${now.toISOString()}
      where id=${sessionId}
    `;
    await persistRemoteAudit(tx, entry);
    if (["ended", "declined", "expired", "failed"].includes(next.state)) {
      await tx`delete from remote_support_live_frames where session_id=${sessionId}`;
      await tx`delete from remote_support_provider_events where session_id=${sessionId} and kind='input'`;
      await tx`update remote_support_provider_events set state='cancelled' where session_id=${sessionId} and kind='it_action' and state in ('pending','delivered')`;
    }
    await bumpRevision(tx, scope, current.agentId);
    return { ...transition, session: next };
  });
  if (!outcome.idempotent) {
    await auditAgentControlPlaneEvent({
      ...scope,
      type: `remote_support.${action}`,
      actorId: actor.id,
      actorType: "user",
      targetId: outcome.session.id,
      correlationId,
      outcome: action === "end" ? "success" : "pending",
      details: {
        accessLevel: outcome.session.accessLevel,
        employeeConsentRequired: action !== "end",
      },
    });
  }
  return outcome.session;
}

export async function closeOperatorSupportTicket(
  scope: EntityScope,
  actor: SessionUser,
  ticketId: string,
  correlationId: string,
) {
  return transitionSupportTicket(scope, actor, ticketId, { action: "close" }, correlationId);
}
