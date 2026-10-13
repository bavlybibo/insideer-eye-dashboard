import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import type { AgentJsonObject } from "@/types/agent-control-plane";
import type { GaDrillRun, GaScaleRun } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function authenticateGaHarness(request: Request) {
  const configured = process.env.GA_HARNESS_TOKEN?.trim();
  if (!configured || configured.length < 24) return false;
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!supplied) return false;
  return timingSafeEqual(digest(configured), digest(supplied));
}

export async function recordGaDrill(input: {
  scope: EntityScope;
  actorId: string;
  drillType: GaDrillRun["drillType"];
  state: GaDrillRun["state"];
  startedAt: string;
  finishedAt?: string;
  evidence: AgentJsonObject;
}) {
  const sql = getPostgresClient();
  const record: GaDrillRun = {
    ...input.scope,
    id: createAgentControlPlaneId("ga_drill"),
    drillType: input.drillType,
    state: input.state,
    actorId: input.actorId,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    evidence: input.evidence,
  };
  await withRlsScope(sql, input.scope, (tx) => tx`
    insert into ga_drill_runs (
      tenant_id, organization_id, environment_id, id, drill_type, state, actor_id,
      started_at, finished_at, evidence, record
    ) values (
      ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
      ${record.id}, ${record.drillType}, ${record.state}, ${record.actorId},
      ${record.startedAt}, ${record.finishedAt ?? null},
      ${tx.json(record.evidence)}, ${tx.json(record)}
    )
  `);
  return record;
}

export async function recordGaScaleRun(input: {
  scope: EntityScope;
  actorId: string;
  state: GaScaleRun["state"];
  durationSeconds: number;
  sampleCount: number;
  failureCount: number;
  p95HealthMs: number;
  maxQueueDepth: number;
  startedAt: string;
  finishedAt?: string;
  evidence: AgentJsonObject;
}) {
  const sql = getPostgresClient();
  const record: GaScaleRun = {
    ...input.scope,
    id: createAgentControlPlaneId("ga_scale"),
    state: input.state,
    actorId: input.actorId,
    durationSeconds: input.durationSeconds,
    sampleCount: input.sampleCount,
    failureCount: input.failureCount,
    p95HealthMs: input.p95HealthMs,
    maxQueueDepth: input.maxQueueDepth,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    evidence: input.evidence,
  };
  await withRlsScope(sql, input.scope, (tx) => tx`
    insert into ga_scale_runs (
      tenant_id, organization_id, environment_id, id, state, actor_id, duration_seconds,
      sample_count, failure_count, p95_health_ms, max_queue_depth, started_at,
      finished_at, evidence, record
    ) values (
      ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
      ${record.id}, ${record.state}, ${record.actorId}, ${record.durationSeconds},
      ${record.sampleCount}, ${record.failureCount}, ${record.p95HealthMs},
      ${record.maxQueueDepth}, ${record.startedAt}, ${record.finishedAt ?? null},
      ${tx.json(record.evidence)}, ${tx.json(record)}
    )
  `);
  return record;
}

export async function listGaEvidence(scope: EntityScope) {
  const sql = getPostgresClient();
  const [drills, scales] = await withRlsScope(sql, scope, (tx) => Promise.all([
    tx<{ record: GaDrillRun }[]>`select record from ga_drill_runs order by started_at desc limit 40`,
    tx<{ record: GaScaleRun }[]>`select record from ga_scale_runs order by started_at desc limit 20`,
  ]));
  return {
    drills: drills.map((row) => row.record),
    scaleRuns: scales.map((row) => row.record),
  };
}
