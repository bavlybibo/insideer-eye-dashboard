import "server-only";

import { toJsonValue } from "@/lib/json-value";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";

export type IntegrationActivityInput = {
  connectorId?: string;
  eventType: string;
  actorId: string;
  what: string;
  why: string;
  evidence?: Record<string, unknown>;
};

export async function recordIntegrationActivityTx(tx: Sql, scope: EntityScope, input: IntegrationActivityInput) {
  const id = `intact_${randomUUID().replaceAll("-", "")}`;
  await tx`insert into integration_activity (id,tenant_id,organization_id,environment_id,connector_id,event_type,actor_id,what,why,evidence,occurred_at)
    values (${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.connectorId ?? null},${input.eventType},${input.actorId},${input.what},${input.why},${tx.json(toJsonValue(input.evidence ?? {}))},${new Date().toISOString()})`;
}

export async function recordIntegrationActivity(scope: EntityScope, input: IntegrationActivityInput) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => recordIntegrationActivityTx(tx, scope, input));
}
