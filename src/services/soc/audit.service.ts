import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { SecurityAuditEvent } from "@/types/insider-risk";
import type { SocAuditFilters } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

export async function getSocAuditCenter(scope: EntityScope, filters: SocAuditFilters = {}) {
  const sql = getPostgresClient();
  const limit = Math.max(1, Math.min(filters.limit ?? 250, 1000));
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ record: SecurityAuditEvent }[]>`
    select record from security_audit_events
    where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId}
      and (${filters.eventType ?? null}::text is null or event_type=${filters.eventType ?? null})
      and (${filters.outcome ?? null}::text is null or outcome=${filters.outcome ?? null})
      and (${filters.actorId ?? null}::text is null or actor_id=${filters.actorId ?? null})
      and (${filters.targetId ?? null}::text is null or record ->> 'targetId'=${filters.targetId ?? null})
      and (
        ${filters.search ?? null}::text is null
        or record::text ilike ${filters.search ? `%${filters.search}%` : null}
      )
    order by occurred_at desc
    limit ${limit}
  `);
  const events = rows.map((row) => row.record);
  const types = new Map<string, number>();
  const actors = new Map<string, number>();
  for (const event of events) {
    types.set(event.type, (types.get(event.type) ?? 0) + 1);
    const actor = event.actorId ?? event.actorType;
    actors.set(actor, (actors.get(actor) ?? 0) + 1);
  }
  return {
    generatedAt: new Date().toISOString(),
    events,
    summary: {
      total: events.length,
      success: events.filter((event) => event.outcome === "success").length,
      pending: events.filter((event) => event.outcome === "pending").length,
      failure: events.filter((event) => event.outcome === "failure").length,
      eventTypes: types.size,
      actors: actors.size,
    },
    facets: {
      types: [...types.entries()].sort((left, right) => right[1] - left[1]).slice(0, 30),
      actors: [...actors.entries()].sort((left, right) => right[1] - left[1]).slice(0, 30),
    },
  };
}
