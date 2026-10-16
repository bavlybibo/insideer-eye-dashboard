import "server-only";

import type { Sql } from "postgres";

import {
  CONTRACT_AUTHORITY_BUNDLE_SHA256,
  CONTRACT_AUTHORITY_VERSION,
  SUPPORT_DELTA_MAX_CHANGES,
  SUPPORT_DELTA_TRANSPORT,
} from "@/config/connected-experience";
import { adaptiveSupportPollDelayMs, classifySupportCursor } from "@/domain/agent-support-delta";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { supportMessageForAgent, supportTicketForAgent } from "@/services/agent-support-contract.service";
import { supportTicketFromRow, type TicketRow } from "@/services/support-query.shared";
import type { AgentIdentity } from "@/types/agent-control-plane";
import type { AgentSupportDelta, AgentSupportSync, RemoteSupportSession, SupportMessage } from "@/types/support";
import type { EntityScope } from "@/types/tenancy";

type ChangeKind = "ticket" | "message" | "remote_support_session";
type ChangeOperation = "upsert" | "remove";
type ChangeRow = {
  minimum_retained: bigint | number | string | null;
  maximum_retained: bigint | number | string | null;
  sequence: bigint | number | string | null;
  entity_kind: ChangeKind | null;
  entity_id: string | null;
  operation: ChangeOperation | null;
  event_type: string | null;
};

function numeric(value: ChangeRow["sequence"]) {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function messageFrom(row: { record: unknown }) {
  return row.record as SupportMessage;
}

function sessionFrom(row: { record: unknown }) {
  return row.record as RemoteSupportSession;
}

async function currentRevision(scope: EntityScope, agentId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ revision: number }[]>`
      select revision from agent_support_revisions
      where tenant_id=${scope.tenantId}
        and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId}
        and agent_id=${agentId}
      limit 1
    `;
    return Number(rows[0]?.revision ?? 0);
  });
}

export async function loadAgentSupportSnapshot(scope: EntityScope, agentId: string): Promise<AgentSupportSync> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const [ticketRows, messageRows, sessionRows, revisionRows] = await Promise.all([
      tx<TicketRow[]>`
        select * from support_tickets
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agentId}
        order by updated_at desc limit 250
      `,
      tx<{ record: unknown }[]>`
        select record from support_messages
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agentId}
        order by created_at asc limit 2000
      `,
      tx<{ record: unknown }[]>`
        select record from remote_support_sessions
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agentId}
        order by updated_at desc limit 100
      `,
      tx<{ revision: number }[]>`
        select revision from agent_support_revisions
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and agent_id=${agentId}
        limit 1
      `,
    ]);
    return {
      tickets: ticketRows.map(supportTicketFromRow).map(supportTicketForAgent),
      messages: messageRows.map(messageFrom).map(supportMessageForAgent),
      remoteSupportSessions: sessionRows.map(sessionFrom),
      remoteSupportAvailable: true,
      remoteSupportProvider: "attended-session-provider-v1",
      serverTime: new Date().toISOString(),
      cursor: String(revisionRows[0]?.revision ?? 0),
    };
  });
}

export async function waitForLegacyAgentSupport(identity: AgentIdentity, cursor: string, timeoutSeconds: number) {
  const initial = Number(cursor) || 0;
  const deadline = Date.now() + Math.min(55, Math.max(5, timeoutSeconds)) * 1000;
  while (Date.now() < deadline) {
    if ((await currentRevision(identity, identity.agentId)) > initial) return loadAgentSupportSnapshot(identity, identity.agentId);
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return loadAgentSupportSnapshot(identity, identity.agentId);
}

async function readChangeWindow(tx: Sql, identity: AgentIdentity, requestedCursor: number) {
  const rows = await tx<ChangeRow[]>`
    with retained as (
      select min(sequence) as minimum_retained
      from agent_support_changes
      where tenant_id=${identity.tenantId}
        and organization_id=${identity.organizationId}
        and environment_id=${identity.environmentId}
        and agent_id=${identity.agentId}
    ), bounds as (
      select retained.minimum_retained, head.high_watermark as maximum_retained
      from retained
      left join agent_support_change_heads head
        on head.tenant_id=${identity.tenantId}
       and head.organization_id=${identity.organizationId}
       and head.environment_id=${identity.environmentId}
       and head.agent_id=${identity.agentId}
    ), changes as (
      select sequence, entity_kind, entity_id, operation, event_type
      from agent_support_changes
      where tenant_id=${identity.tenantId}
        and organization_id=${identity.organizationId}
        and environment_id=${identity.environmentId}
        and agent_id=${identity.agentId}
        and sequence > ${requestedCursor}
      order by sequence asc
      limit ${SUPPORT_DELTA_MAX_CHANGES}
    )
    select bounds.minimum_retained, bounds.maximum_retained,
           changes.sequence, changes.entity_kind, changes.entity_id, changes.operation, changes.event_type
    from bounds
    left join changes on true
    order by changes.sequence asc nulls last
  `;
  const first = rows[0];
  return {
    minimumRetained: numeric(first?.minimum_retained ?? null),
    maximumRetained: numeric(first?.maximum_retained ?? null),
    changes: rows.flatMap((row) => {
      const sequence = numeric(row.sequence);
      if (sequence === null || !row.entity_kind || !row.entity_id || !row.operation) return [];
      return [{ sequence, entityKind: row.entity_kind, entityId: row.entity_id, operation: row.operation, eventType: row.event_type ?? "unknown" }];
    }),
  };
}

function latestEntityChanges(changes: Awaited<ReturnType<typeof readChangeWindow>>["changes"]) {
  const latest = new Map<string, (typeof changes)[number]>();
  for (const change of changes) latest.set(`${change.entityKind}:${change.entityId}`, change);
  return [...latest.values()].sort((left, right) => left.sequence - right.sequence);
}

async function buildAgentSupportDelta(identity: AgentIdentity, cursor: string, correlationId: string): Promise<AgentSupportDelta> {
  const sql = getPostgresClient();
  return withRlsScope(sql, identity, async (tx) => {
    const requestedNumber = /^\d+$/u.test(cursor.trim()) && Number.isSafeInteger(Number(cursor)) ? Number(cursor) : 0;
    const window = await readChangeWindow(tx, identity, requestedNumber);
    const decision = classifySupportCursor({
      requested: cursor,
      minimumRetained: window.minimumRetained,
      maximumRetained: window.maximumRetained,
    });
    const serverTime = new Date().toISOString();
    if (decision.continuity === "snapshot_required") {
      return {
        schemaVersion: "2.0",
        transport: SUPPORT_DELTA_TRANSPORT,
        correlationId,
        authorityVersion: CONTRACT_AUTHORITY_VERSION,
        authorityBundleSha256: CONTRACT_AUTHORITY_BUNDLE_SHA256,
        continuity: "snapshot_required",
        resetReason: decision.resetReason,
        cursor: String(decision.cursor),
        serverTime,
        hasMore: false,
        upserts: { tickets: [], messages: [], remoteSupportSessions: [] },
        removals: { ticketIds: [], messageIds: [], remoteSupportSessionIds: [] },
        remoteSupportAvailable: true,
        remoteSupportProvider: "attended-session-provider-v1",
      };
    }

    const compacted = latestEntityChanges(window.changes);
    const ticketUpserts = compacted.filter((item) => item.entityKind === "ticket" && item.operation === "upsert").map((item) => item.entityId);
    const messageUpserts = compacted.filter((item) => item.entityKind === "message" && item.operation === "upsert").map((item) => item.entityId);
    const sessionUpserts = compacted.filter((item) => item.entityKind === "remote_support_session" && item.operation === "upsert").map((item) => item.entityId);
    const ticketRemovals = compacted.filter((item) => item.entityKind === "ticket" && item.operation === "remove").map((item) => item.entityId);
    const messageRemovals = compacted.filter((item) => item.entityKind === "message" && item.operation === "remove").map((item) => item.entityId);
    const sessionRemovals = compacted.filter((item) => item.entityKind === "remote_support_session" && item.operation === "remove").map((item) => item.entityId);

    const [ticketRows, messageRows, sessionRows] = await Promise.all([
      ticketUpserts.length ? tx<TicketRow[]>`
        select * from support_tickets
        where tenant_id=${identity.tenantId}
          and organization_id=${identity.organizationId}
          and environment_id=${identity.environmentId}
          and agent_id=${identity.agentId}
          and id = any(${ticketUpserts}::text[])
      ` : Promise.resolve([] as TicketRow[]),
      messageUpserts.length ? tx<{ record: unknown }[]>`
        select record from support_messages
        where tenant_id=${identity.tenantId}
          and organization_id=${identity.organizationId}
          and environment_id=${identity.environmentId}
          and agent_id=${identity.agentId}
          and id = any(${messageUpserts}::text[])
      ` : Promise.resolve([] as { record: unknown }[]),
      sessionUpserts.length ? tx<{ record: unknown }[]>`
        select record from remote_support_sessions
        where tenant_id=${identity.tenantId}
          and organization_id=${identity.organizationId}
          and environment_id=${identity.environmentId}
          and agent_id=${identity.agentId}
          and id = any(${sessionUpserts}::text[])
      ` : Promise.resolve([] as { record: unknown }[]),
    ]);

    const lastSequence = window.changes.at(-1)?.sequence ?? requestedNumber;
    const maximum = window.maximumRetained ?? lastSequence;
    return {
      schemaVersion: "2.0",
      transport: SUPPORT_DELTA_TRANSPORT,
      correlationId,
      authorityVersion: CONTRACT_AUTHORITY_VERSION,
      authorityBundleSha256: CONTRACT_AUTHORITY_BUNDLE_SHA256,
      continuity: "continuous",
      cursor: String(lastSequence),
      serverTime,
      hasMore: lastSequence < maximum,
      upserts: {
        tickets: ticketRows.map(supportTicketFromRow).map(supportTicketForAgent),
        messages: messageRows.map(messageFrom).map(supportMessageForAgent),
        remoteSupportSessions: sessionRows.map(sessionFrom),
      },
      removals: {
        ticketIds: ticketRemovals,
        messageIds: messageRemovals,
        remoteSupportSessionIds: sessionRemovals,
      },
      remoteSupportAvailable: true,
      remoteSupportProvider: "attended-session-provider-v1",
    };
  });
}

export async function waitForAgentSupportDelta(identity: AgentIdentity, cursor: string, timeoutSeconds: number, correlationId: string) {
  const deadline = Date.now() + Math.min(55, Math.max(5, timeoutSeconds)) * 1000;
  let emptyPolls = 0;
  while (true) {
    const delta = await buildAgentSupportDelta(identity, cursor, correlationId);
    if (delta.continuity === "snapshot_required" || delta.hasMore || delta.upserts.tickets.length || delta.upserts.messages.length || delta.upserts.remoteSupportSessions.length || delta.removals.ticketIds.length || delta.removals.messageIds.length || delta.removals.remoteSupportSessionIds.length) {
      return delta;
    }
    if (Date.now() >= deadline) return delta;
    await new Promise((resolve) => setTimeout(resolve, Math.min(adaptiveSupportPollDelayMs(emptyPolls), Math.max(0, deadline - Date.now()))));
    emptyPolls += 1;
  }
}

export async function pruneExpiredAgentSupportChanges(scope: EntityScope, batchSize = 500) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ sequence: bigint | number | string }[]>`
      with doomed as (
        select sequence from agent_support_changes
        where tenant_id=${scope.tenantId}
          and organization_id=${scope.organizationId}
          and environment_id=${scope.environmentId}
          and expires_at < now()
        order by sequence
        for update skip locked
        limit ${Math.min(5_000, Math.max(1, batchSize))}
      )
      delete from agent_support_changes target
      using doomed
      where target.sequence=doomed.sequence
      returning target.sequence
    `;
    return rows.length;
  });
}
