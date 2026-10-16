import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { LegalHold, RetentionDataClass, RetentionPolicy } from "@/types/enterprise-security";
import type { EntityScope } from "@/types/tenancy";

const deleteEnabled = () => process.env.RETENTION_DESTRUCTIVE_EXECUTION_ENABLED === "true";

export async function getRetentionPosture(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const policyRows = await tx<Record<string, unknown>[]>`select * from data_retention_policies order by data_class`;
    const policies = policyRows.map((row) => ({
      id: String(row.id),
      tenantId: String(row.tenant_id),
      organizationId: String(row.organization_id),
      environmentId: String(row.environment_id),
      dataClass: row.data_class as RetentionPolicy["dataClass"],
      retentionDays: Number(row.retention_days),
      action: row.action as RetentionPolicy["action"],
      state: row.state as RetentionPolicy["state"],
      ownerId: String(row.owner_id),
      reason: String(row.reason),
      version: Number(row.version),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
    const holdRows = await tx<Record<string, unknown>[]>`select * from legal_holds order by created_at desc`;
    const holds: LegalHold[] = holdRows.map((row) => ({
      id: String(row.id),
      tenantId: String(row.tenant_id),
      organizationId: String(row.organization_id),
      environmentId: String(row.environment_id),
      name: String(row.name),
      dataClass: row.data_class as LegalHold["dataClass"],
      reason: String(row.reason),
      externalReference: row.external_reference ? String(row.external_reference) : undefined,
      state: row.state as LegalHold["state"],
      createdBy: String(row.created_by),
      createdAt: String(row.created_at),
      expiresAt: row.expires_at ? String(row.expires_at) : undefined,
      releasedBy: row.released_by ? String(row.released_by) : undefined,
      releasedAt: row.released_at ? String(row.released_at) : undefined,
      releaseReason: row.release_reason ? String(row.release_reason) : undefined,
    }));
    return { policies, holds, destructiveExecutionEnabled: deleteEnabled() };
  });
}

export async function upsertRetentionPolicy(
  scope: EntityScope,
  input: { dataClass: RetentionDataClass; retentionDays: number; action: "retain" | "delete"; state: "enabled" | "disabled"; reason: string },
  actorId: string,
) {
  if (input.dataClass === "security_audit" && input.action === "delete") {
    throw new Error("Security audit retention cannot be configured for in-place deletion; export/immutable retention is required.");
  }
  const sql = getPostgresClient();
  const now = new Date().toISOString();
  const policy = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ id: string; version: number; created_at: string }[]>`select id,version,created_at::text from data_retention_policies where data_class=${input.dataClass} for update`;
    const current = rows[0];
    const id = current?.id ?? `ret_${crypto.randomUUID()}`;
    const version = (current?.version ?? 0) + 1;
    const record = { id, ...scope, ...input, ownerId: actorId, version, createdAt: current?.created_at ?? now, updatedAt: now };
    await tx`
      insert into data_retention_policies(id,tenant_id,organization_id,environment_id,data_class,retention_days,action,state,owner_id,reason,version,created_at,updated_at)
      values(${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.dataClass},${input.retentionDays},${input.action},${input.state},${actorId},${input.reason},${version},${record.createdAt},${now})
      on conflict(tenant_id,organization_id,environment_id,data_class) do update set
        retention_days=excluded.retention_days,action=excluded.action,state=excluded.state,owner_id=excluded.owner_id,reason=excluded.reason,version=excluded.version,updated_at=excluded.updated_at
    `;
    return record;
  });
  await recordSecurityAuditEvent({ ...scope, type: "retention.policy_updated", actorId, actorType: "user", targetId: policy.id, correlationId: crypto.randomUUID(), outcome: "success", details: { dataClass: input.dataClass, retentionDays: input.retentionDays, action: input.action } });
  return policy;
}

export async function createLegalHold(
  scope: EntityScope,
  input: { name: string; dataClass: "all" | RetentionDataClass; reason: string; externalReference?: string; expiresAt?: string },
  actorId: string,
) {
  if (input.expiresAt && new Date(input.expiresAt).getTime() <= Date.now()) throw new Error("Legal hold expiry must be in the future.");
  const sql = getPostgresClient();
  const id = `hold_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await withRlsScope(sql, scope, async (tx) => {
    await tx`insert into legal_holds(id,tenant_id,organization_id,environment_id,name,data_class,reason,external_reference,state,created_by,created_at,expires_at) values(${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.name},${input.dataClass},${input.reason},${input.externalReference ?? null},'active',${actorId},${now},${input.expiresAt ?? null})`;
  });
  await recordSecurityAuditEvent({ ...scope, type: "retention.legal_hold_created", actorId, actorType: "user", targetId: id, correlationId: crypto.randomUUID(), outcome: "success", details: { dataClass: input.dataClass, reason: input.reason } });
  return { id, state: "active" as const };
}

export async function releaseLegalHold(scope: EntityScope, holdId: string, reason: string, actorId: string) {
  const sql = getPostgresClient();
  const now = new Date().toISOString();
  await withRlsScope(sql, scope, async (tx) => {
    const result = await tx`update legal_holds set state='released',released_by=${actorId},released_at=${now},release_reason=${reason} where id=${holdId} and state='active'`;
    if (!result.count) throw new Error("Active legal hold not found.");
  });
  await recordSecurityAuditEvent({ ...scope, type: "retention.legal_hold_released", actorId, actorType: "user", targetId: holdId, correlationId: crypto.randomUUID(), outcome: "success", details: { reason } });
  return { releasedAt: now };
}

export async function executeRetentionPolicy(scope: EntityScope, dataClass: RetentionDataClass, actorId: string, reason: string) {
  if (!deleteEnabled()) throw new Error("Destructive retention execution is disabled by deployment policy.");
  if (dataClass==="security_audit") throw new Error("Security audit events are append-only and cannot be deleted by the application retention executor.");
  const sql = getPostgresClient();
  const result = await withRlsScope(sql, scope, async (tx) => {
    const holds = await tx<{ count: number }[]>`select count(*)::int count from legal_holds where state='active' and (expires_at is null or expires_at>now()) and data_class in ('all',${dataClass})`;
    if ((holds[0]?.count ?? 0) > 0) throw new Error("An active legal hold blocks retention deletion for this data class.");
    const policies = await tx<{ retention_days: number }[]>`select retention_days from data_retention_policies where data_class=${dataClass} and state='enabled' and action='delete' limit 1`;
    const days = policies[0]?.retention_days;
    if (!days) throw new Error("No enabled delete retention policy exists for this data class.");

    let deleted = 0;
    if (dataClass === "telemetry") deleted += (await tx`delete from telemetry_events where occurred_at < now() - (${days}::text || ' days')::interval`).count;
    if (dataClass === "agent_health") {
      deleted += (await tx`delete from agent_heartbeats where observed_at < now() - (${days}::text || ' days')::interval`).count;
      deleted += (await tx`delete from agent_fleet_performance_reports where observed_at < now() - (${days}::text || ' days')::interval`).count;
      deleted += (await tx`delete from agent_endpoint_operations_reports where observed_at < now() - (${days}::text || ' days')::interval`).count;
    }
    if (dataClass === "integration_events") deleted += (await tx`delete from integration_events where ingested_at < now() - (${days}::text || ' days')::interval`).count;
    if (dataClass === "hunting_runs") {
      deleted += (await tx`delete from hunting_query_runs where observed_at < now() - (${days}::text || ' days')::interval`).count;
      deleted += (await tx`delete from hunting_schedule_runs where started_at < now() - (${days}::text || ' days')::interval`).count;
    }
    if (dataClass === "detection_runs") deleted += (await tx`delete from detection_rule_runs where started_at < now() - (${days}::text || ' days')::interval`).count;
    if (dataClass === "support_messages") deleted += (await tx`delete from support_messages where created_at < now() - (${days}::text || ' days')::interval`).count;
    if (dataClass === "visual_evidence") {
      deleted += (await tx`delete from agent_evidence_snapshots where retention_until < now() or captured_at < now() - (${days}::text || ' days')::interval`).count;
    }
    return { deleted, retentionDays: days };
  });
  await recordSecurityAuditEvent({ ...scope, type: "retention.execution_completed", actorId, actorType: "user", targetId: dataClass, correlationId: crypto.randomUUID(), outcome: "success", details: { dataClass, deleted: result.deleted, retentionDays: result.retentionDays, reason } });
  return result;
}
