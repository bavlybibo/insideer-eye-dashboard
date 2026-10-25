import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { SupportRealtimeEvent } from "@/types/support";
import type { EntityScope } from "@/types/tenancy";

type EventRow = {
  sequence: string;
  event_type: SupportRealtimeEvent["type"];
  ticket_id: string | null;
  session_id: string | null;
  message_id: string | null;
  occurred_at: string | Date;
};

export async function pruneAndReadSupportRealtimeCursor(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    await tx`delete from support_realtime_events where expires_at <= now()`;
    const rows = await tx<{ sequence: string }[]>`
      select coalesce(max(sequence), 0)::text as sequence
      from support_realtime_events
      where expires_at > now()
    `;
    return rows[0]?.sequence ?? "0";
  });
}

export async function loadSupportRealtimeEvents(scope: EntityScope, after: string, limit: number): Promise<SupportRealtimeEvent[]> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<EventRow[]>`
      select sequence::text, event_type, ticket_id, session_id, message_id, occurred_at
      from support_realtime_events
      where sequence > ${after}::bigint and expires_at > now()
      order by sequence asc
      limit ${limit}
    `;
    return rows.map((row) => ({
      cursor: row.sequence,
      type: row.event_type,
      ticketId: row.ticket_id ?? undefined,
      sessionId: row.session_id ?? undefined,
      messageId: row.message_id ?? undefined,
      occurredAt: row.occurred_at instanceof Date ? row.occurred_at.toISOString() : new Date(row.occurred_at).toISOString(),
    }));
  });
}
