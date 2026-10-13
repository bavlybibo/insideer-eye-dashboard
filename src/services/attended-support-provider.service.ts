import "server-only";

import { toJsonValue } from "@/lib/json-value";

import { createHash, randomUUID } from "node:crypto";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import type { AgentIdentity } from "@/types/agent-control-plane";
import type {
  RemoteSupportInputEvent,
  RemoteSupportItAction,
  RemoteSupportItActionReceipt,
  RemoteSupportMediaState,
  RemoteSupportProviderCapability,
  RemoteSupportSession,
} from "@/types/support";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser } from "@/types/user";

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

function sessionFrom(row: { record: unknown }) {
  return row.record as RemoteSupportSession;
}

function requireSaneProviderTimestamp(value: string, label: string) {
  const observedMs = Date.parse(value);
  if (!Number.isFinite(observedMs) || observedMs > Date.now() + 5 * 60_000) {
    throw new Error(`${label} timestamp is invalid.`);
  }
}

export async function waitRemoteSupportProviderEvents(identity: AgentIdentity, sessionId: string, cursor: string) {
  const after = Math.max(0, Number.parseInt(cursor, 10) || 0);
  const sql = getPostgresClient();
  return withRlsScope(sql, identity, async (tx) => {
    const sessions = await tx<
      { record: unknown }[]
    >`select record from remote_support_sessions where id=${sessionId} and agent_id=${identity.agentId} limit 1 for update`;
    if (!sessions[0]) throw new Error("Remote support session was not found for this Agent.");
    const session = sessionFrom(sessions[0]);
    if (["ended", "declined", "expired", "failed"].includes(session.state))
      return { cursor: String(after), inputEvents: [], itActions: [] };
    // The cursor is the endpoint's acknowledgement of the previous batch. Input events are
    // transport data, not a keystroke/pointer history, so acknowledged input rows are deleted.
    await tx`delete from remote_support_provider_events where session_id=${sessionId} and agent_id=${identity.agentId} and kind='input' and state='delivered' and sequence <= ${after}`;
    const rows = await tx<{ id: string; sequence: string; kind: string; record: unknown }[]>`
      select id,sequence,kind,record from remote_support_provider_events
      where session_id=${sessionId} and agent_id=${identity.agentId} and sequence > ${after}
        and state in ('pending','delivered')
      order by sequence asc limit 100
    `;
    const maxCursor = rows.reduce((max, row) => Math.max(max, Number(row.sequence)), after);
    for (const row of rows)
      await tx`update remote_support_provider_events set state='delivered',delivered_at=coalesce(delivered_at,now()) where id=${row.id}`;
    return {
      cursor: String(maxCursor),
      inputEvents: rows.filter((row) => row.kind === "input").map((row) => row.record),
      itActions: rows.filter((row) => row.kind === "it_action").map((row) => row.record),
    };
  });
}

export async function storeRemoteSupportFrame(input: {
  identity: AgentIdentity;
  sessionId: string;
  bytes: Uint8Array;
  capturedAt: string;
  width: number;
  height: number;
  displayCount: number;
  correlationId: string;
}) {
  if (input.bytes.byteLength < 1 || input.bytes.byteLength > 4 * 1024 * 1024)
    throw new Error("Remote-support frame must be between 1 byte and 4 MiB.");
  requireSaneProviderTimestamp(input.capturedAt, "Remote-support frame capture");
  const sql = getPostgresClient();
  const sha256 = digest(input.bytes);
  await withRlsScope(sql, input.identity, async (tx) => {
    const rows = await tx<
      { record: unknown }[]
    >`select record from remote_support_sessions where id=${input.sessionId} and agent_id=${input.identity.agentId} limit 1 for update`;
    if (!rows[0]) throw new Error("Remote support session was not found for this Agent.");
    const session = sessionFrom(rows[0]);
    if (session.state !== "active")
      throw new Error("Frames are accepted only while the employee-consented session is active.");
    if (!session.visibleSessionBanner)
      throw new Error("Remote-support frame rejected because the visible session banner is not active.");
    await tx`
      insert into remote_support_live_frames(session_id,tenant_id,organization_id,environment_id,agent_id,captured_at,width,height,display_count,transport,sha256,image_bytes,updated_at)
      values(${input.sessionId},${input.identity.tenantId},${input.identity.organizationId},${input.identity.environmentId},${input.identity.agentId},${input.capturedAt},${input.width},${input.height},${input.displayCount},'jpeg-frame-v1',${sha256},${Buffer.from(input.bytes)},now())
      on conflict(session_id) do update set captured_at=excluded.captured_at,width=excluded.width,height=excluded.height,display_count=excluded.display_count,transport=excluded.transport,sha256=excluded.sha256,image_bytes=excluded.image_bytes,updated_at=now()
    `;
  });
  return { accepted: true, sha256, capturedAt: input.capturedAt };
}

export async function reportRemoteSupportProviderState(
  identity: AgentIdentity,
  sessionId: string,
  report: {
    sessionId: string;
    providerState: string;
    providerCapabilities: RemoteSupportProviderCapability[];
    mediaState: RemoteSupportMediaState;
    observedAt: string;
  },
  correlationId: string,
) {
  if (report.sessionId !== sessionId) throw new Error("Provider state session ID does not match the route.");
  requireSaneProviderTimestamp(report.observedAt, "Remote-support provider state");
  const capabilities = [...new Set(report.providerCapabilities)];
  const activeViewStates = new Set(["view_active", "control_active", "elevated_active"]);
  if (activeViewStates.has(report.providerState) && !capabilities.includes("screen_view"))
    throw new Error("Active remote-support media requires the provider to report screen_view capability.");
  if (
    ["control_active", "elevated_active"].includes(report.providerState) &&
    !capabilities.includes("mouse_keyboard_control")
  )
    throw new Error("Active remote control requires the provider to report mouse_keyboard_control capability.");
  if (report.providerState === "elevated_active" && !capabilities.includes("jit_elevation_broker"))
    throw new Error("Active JIT elevation requires the provider to report jit_elevation_broker capability.");
  const sql = getPostgresClient();
  const next = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<
      { record: unknown }[]
    >`select record from remote_support_sessions where id=${sessionId} and agent_id=${identity.agentId} limit 1 for update`;
    if (!rows[0]) throw new Error("Remote support session was not found for this Agent.");
    const current = sessionFrom(rows[0]);
    if (["ended", "declined", "expired", "failed"].includes(current.state)) {
      throw new Error("Terminal remote-support sessions do not accept provider-state updates.");
    }
    const now = Date.now();
    const elevationExpired =
      current.accessLevel === "elevated" &&
      current.elevationExpiresAt !== undefined &&
      Date.parse(current.elevationExpiresAt) <= now;
    const effectiveAccessLevel = elevationExpired ? "control" : current.accessLevel;
    const effectiveProviderState =
      elevationExpired && report.providerState === "elevated_active"
        ? "control_authorized_provider_refresh_required"
        : report.providerState;
    const updated: RemoteSupportSession = {
      ...current,
      accessLevel: effectiveAccessLevel,
      elevationExpiresAt: elevationExpired ? undefined : current.elevationExpiresAt,
      provider: "agent-0191-native-attended-provider",
      providerState: effectiveProviderState,
      providerCapabilities: capabilities,
      mediaState: report.mediaState,
      itActionsAvailable: capabilities.includes("typed_it_actions")
        ? remoteItActionsForAccess(effectiveAccessLevel)
        : [],
    };
    await tx`update remote_support_sessions set
      access_level=${updated.accessLevel},
      elevation_expires_at=${updated.elevationExpiresAt ?? null},
      provider=${updated.provider},
      provider_state=${updated.providerState},
      record=${tx.json(toJsonValue(updated))},
      transition_revision=transition_revision+${elevationExpired ? 1 : 0},
      updated_at=now()
      where id=${sessionId}
    `;
    return updated;
  });
  await auditAgentControlPlaneEvent({
    ...identity,
    type: "remote_support.provider_state",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: sessionId,
    correlationId,
    outcome: "success",
    details: {
      providerState: next.providerState,
      providerReportedState: report.providerState,
      providerCapabilities: capabilities,
      accessLevel: next.accessLevel,
    },
  });
  return next;
}

export async function recordRemoteSupportItActionResult(
  identity: AgentIdentity,
  sessionId: string,
  actionId: string,
  receipt: RemoteSupportItActionReceipt,
  correlationId: string,
) {
  if (receipt.sessionId !== sessionId || receipt.actionId !== actionId)
    throw new Error("Remote-support action receipt does not match the route.");
  requireSaneProviderTimestamp(receipt.observedAt, "Remote-support IT-action receipt");
  const sql = getPostgresClient();
  const outcome = await withRlsScope(sql, identity, async (tx) => {
    const rows = await tx<
      { record: unknown }[]
    >`select record from remote_support_sessions where id=${sessionId} and agent_id=${identity.agentId} limit 1 for update`;
    if (!rows[0]) throw new Error("Remote support session was not found for this Agent.");
    const current = sessionFrom(rows[0]);
    const events = await tx<
      { kind: string; state: string; record: unknown }[]
    >`select kind,state,record from remote_support_provider_events where session_id=${sessionId} and agent_id=${identity.agentId} and id=${actionId} limit 1 for update`;
    if (!events[0] || events[0].kind !== "it_action")
      throw new Error("Remote-support IT action was not queued for this session.");
    const requested = events[0].record as { action?: string };
    if (requested.action !== receipt.action)
      throw new Error("Remote-support IT action receipt does not match the queued action.");
    if (!["pending", "delivered"].includes(events[0].state)) {
      const previous = current.lastItAction;
      const sameReceipt =
        events[0].state === "completed" &&
        previous?.actionId === receipt.actionId &&
        previous.action === receipt.action &&
        previous.success === receipt.success &&
        previous.observedAt === receipt.observedAt;
      if (sameReceipt) return { session: current, idempotent: true };
      throw new Error("Remote-support IT action receipt is already terminal with different evidence.");
    }
    const updated: RemoteSupportSession = { ...current, lastItAction: receipt };
    await tx`update remote_support_sessions set record=${tx.json(toJsonValue(updated))},updated_at=now() where id=${sessionId}`;
    await tx`update remote_support_provider_events set state='completed',completed_at=now() where session_id=${sessionId} and id=${actionId}`;
    return { session: updated, idempotent: false };
  });
  if (!outcome.idempotent) {
    await auditAgentControlPlaneEvent({
      ...identity,
      type: "remote_support.it_action_result",
      actorId: identity.agentId,
      actorType: "collector",
      targetId: actionId,
      correlationId,
      outcome: receipt.success ? "success" : "failure",
      details: {
        sessionId,
        action: receipt.action,
        accessLevel: receipt.accessLevel,
        providerObservedAt: receipt.observedAt,
      },
    });
  }
  return receipt;
}

export async function getRemoteSupportLiveFrame(scope: EntityScope, sessionId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { image_bytes: Buffer; sha256: string; captured_at: string; width: number; height: number }[]
    >`
      select f.image_bytes,f.sha256,f.captured_at,f.width,f.height
      from remote_support_live_frames f
      join remote_support_sessions s on s.id=f.session_id
      where f.session_id=${sessionId} and s.state='active' and s.visible_session_banner=true
      limit 1
    `;
    return rows[0] ?? null;
  });
}

const remoteItActionMinimumAccess: Record<RemoteSupportItAction, RemoteSupportSession["accessLevel"]> = {
  run_connection_test: "view_only",
  collect_diagnostics: "view_only",
  flush_dns: "control",
  restart_explorer: "control",
  refresh_policy: "control",
  renew_ip: "elevated",
  restart_print_spooler: "elevated",
  restart_windows_audio: "elevated",
  restart_agent: "elevated",
};
const remoteAccessRank: Record<RemoteSupportSession["accessLevel"], number> = { view_only: 0, control: 1, elevated: 2 };
function remoteItActionsForAccess(level: RemoteSupportSession["accessLevel"]): RemoteSupportItAction[] {
  return (Object.keys(remoteItActionMinimumAccess) as RemoteSupportItAction[]).filter(
    (action) => remoteAccessRank[level] >= remoteAccessRank[remoteItActionMinimumAccess[action]],
  );
}

export async function queueOperatorRemoteSupportProviderEvent(input: {
  scope: EntityScope;
  actor: SessionUser;
  actorCanUseElevation: boolean;
  sessionId: string;
  correlationId: string;
  event:
    | { kind: "input"; input: Omit<RemoteSupportInputEvent, "sessionId" | "sequence" | "observedAt"> }
    | { kind: "it_action"; action: RemoteSupportItAction; reason: string };
}) {
  const sql = getPostgresClient();
  const queued = await withRlsScope(sql, input.scope, async (tx) => {
    const sessions = await tx<
      {
        agent_id: string;
        state: string;
        access_level: RemoteSupportSession["accessLevel"];
        visible_session_banner: boolean;
        record: unknown;
      }[]
    >`
      select agent_id,state,access_level,visible_session_banner,record from remote_support_sessions where id=${input.sessionId} limit 1 for update
    `;
    if (!sessions[0]) throw new Error("Remote-support session was not found.");
    let session = sessions[0].record as RemoteSupportSession;
    if (sessions[0].state !== "active" || !sessions[0].visible_session_banner)
      throw new Error("Provider events require an active employee-consented session with a visible banner.");
    if (
      session.accessLevel === "elevated" &&
      session.elevationExpiresAt &&
      Date.parse(session.elevationExpiresAt) <= Date.now()
    ) {
      session = {
        ...session,
        accessLevel: "control",
        elevationExpiresAt: undefined,
        providerState:
          session.providerState === "elevated_active"
            ? "control_authorized_provider_refresh_required"
            : session.providerState,
      };
      await tx`update remote_support_sessions set
        access_level='control',elevation_expires_at=null,provider_state=${session.providerState},
        record=${tx.json(toJsonValue(session))},transition_revision=transition_revision+1,updated_at=now()
        where id=${input.sessionId}
      `;
    }

    const capabilities = new Set(session.providerCapabilities ?? []);
    if (input.event.kind === "input") {
      if (session.accessLevel === "elevated" && !input.actorCanUseElevation)
        throw new Error("Remote input in an elevated session requires JIT elevation authority.");
      if (remoteAccessRank[session.accessLevel] < remoteAccessRank.control)
        throw new Error("Remote input requires employee-approved Control access.");
      if (!capabilities.has("mouse_keyboard_control"))
        throw new Error("The active provider has not reported mouse/keyboard control capability.");
      const mediaWidth = typeof session.mediaState?.width === "number" ? session.mediaState.width : undefined;
      const mediaHeight = typeof session.mediaState?.height === "number" ? session.mediaState.height : undefined;
      if (
        input.event.input.x !== undefined &&
        mediaWidth &&
        (input.event.input.x < 0 || input.event.input.x >= mediaWidth)
      )
        throw new Error("Remote input X coordinate is outside the active frame.");
      if (
        input.event.input.y !== undefined &&
        mediaHeight &&
        (input.event.input.y < 0 || input.event.input.y >= mediaHeight)
      )
        throw new Error("Remote input Y coordinate is outside the active frame.");
      const id = `RPE_${randomUUID().replaceAll("-", "")}`;
      const placeholder = {
        sessionId: input.sessionId,
        sequence: 0,
        ...input.event.input,
        observedAt: new Date().toISOString(),
      };
      const rows = await tx<{ sequence: string }[]>`
        insert into remote_support_provider_events(id,tenant_id,organization_id,environment_id,session_id,agent_id,kind,record,state)
        values(${id},${input.scope.tenantId},${input.scope.organizationId},${input.scope.environmentId},${input.sessionId},${sessions[0].agent_id},'input',${tx.json(placeholder)},'pending')
        returning sequence
      `;
      const sequence = Number(rows[0]?.sequence ?? 0);
      const record: RemoteSupportInputEvent = {
        sessionId: input.sessionId,
        sequence,
        ...input.event.input,
        observedAt: placeholder.observedAt,
      };
      await tx`update remote_support_provider_events set record=${tx.json(record)} where id=${id}`;
      return { id, sequence, kind: "input" as const, agentId: sessions[0].agent_id, detail: record.kind };
    }

    if (!capabilities.has("typed_it_actions"))
      throw new Error("The active provider has not reported typed IT-action capability.");
    const required = remoteItActionMinimumAccess[input.event.action];
    if (remoteAccessRank[session.accessLevel] < remoteAccessRank[required])
      throw new Error(`${input.event.action} requires ${required.replaceAll("_", " ")} employee-approved access.`);
    const id = `RSA_${randomUUID().replaceAll("-", "")}`;
    const requestedAt = new Date().toISOString();
    const record = {
      actionId: id,
      sessionId: input.sessionId,
      action: input.event.action,
      reason: input.event.reason,
      requestedAt,
    };
    const rows = await tx<{ sequence: string }[]>`
      insert into remote_support_provider_events(id,tenant_id,organization_id,environment_id,session_id,agent_id,kind,record,state)
      values(${id},${input.scope.tenantId},${input.scope.organizationId},${input.scope.environmentId},${input.sessionId},${sessions[0].agent_id},'it_action',${tx.json(record)},'pending')
      returning sequence
    `;
    return {
      id,
      sequence: Number(rows[0]?.sequence ?? 0),
      kind: "it_action" as const,
      agentId: sessions[0].agent_id,
      detail: input.event.action,
    };
  });
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: queued.kind === "input" ? "remote_support.input.queued" : "remote_support.it_action.queued",
    actorId: input.actor.id,
    actorType: "user",
    targetId: queued.id,
    correlationId: input.correlationId,
    outcome: "pending",
    details: { sessionId: input.sessionId, agentId: queued.agentId, sequence: queued.sequence, detail: queued.detail },
  });
  return { id: queued.id, sequence: queued.sequence, kind: queued.kind, queued: true };
}
