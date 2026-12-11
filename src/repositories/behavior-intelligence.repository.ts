import "server-only";
import { randomUUID } from "node:crypto";
import { getPostgresClient } from "@/repositories/postgres-insider-risk/client";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { BehaviorScope, DailyBehaviorRow } from "@/lib/behavior-intelligence/features";
import type { ActorBinding, BehaviorSourceEvent, DayCoverage } from "@/lib/behavior-intelligence/telemetry";
import {
  assertNativeCoverageProof,
  coverageForDay,
  type StoredCoverageReceipt,
} from "@/lib/behavior-intelligence/coverage";
type JsonRecord = Record<string, unknown>;
function jsonValue(value: JsonRecord) {
  const encoded = JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === "number" && !Number.isFinite(item)) throw new Error("BEHAVIOR_NONFINITE_RECORD");
    if (typeof item === "bigint" || typeof item === "function" || typeof item === "symbol")
      throw new Error("BEHAVIOR_INVALID_RECORD");
    return item;
  });
  return JSON.parse(encoded) as Parameters<ReturnType<typeof getPostgresClient>["json"]>[0];
}
type Stored = {
  id: string;
  state: string;
  record: JsonRecord;
  user_id: string;
  analysis_date: string;
  updated_at: string;
};
export async function behaviorWorkspace(scope: BehaviorScope) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const analyses = await tx<
      Stored[]
    >`select id,state,record,user_id,analysis_date::text,updated_at::text from behavior_analyses
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
   order by analysis_date desc,updated_at desc limit 100`;
    const bindings =
      await tx`select device_id,local_actor,user_id,verified_by,source_proof_event_id from behavior_actor_bindings
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} order by device_id,user_id limit 500`;
    const reviews =
      await tx`select id,analysis_id,reviewer_id,disposition,note,created_at::text from behavior_review_events
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
   order by created_at desc limit 100`;
    const actors =
      await tx`select distinct on (record->>'deviceId',record->>'userId') record->>'deviceId' as "deviceId",
      record->>'userId' as "localActor", id as "eventId", record#>>'{metadata,provider}' as provider,
      occurred_at::text as "occurredAt", record#>>'{metadata,actorKind}' as "actorKind" from telemetry_events
      where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
      and record->>'userId' is not null and record#>>'{metadata,actorAttribution}' in ('kernel_audit_loginuid','native_audit_subject_sid')
      and truth_state in ('provider_observed','partial') and record->>'simulatedScenarioId' is null
      order by record->>'deviceId',record->>'userId',occurred_at desc limit 500`;
    const coverage =
      await tx`select device_id as "deviceId",user_id as "userId",category,state,start_utc::text as "startUtc",end_utc::text as "endUtc",
      record#>>'{receipt,provider}' as provider,record#>>'{receipt,scopeHash}' as "scopeHash" from behavior_coverage_evidence
      where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
      order by end_utc desc limit 500`;
    return {
      actors: Array.from(actors),
      coverage: Array.from(coverage),
      analyses: analyses.map((analysis) => {
        const evidence = Array.isArray(analysis.record.evidenceIds) ? analysis.record.evidenceIds : [];
        return {
          ...analysis,
          record: {
            ...analysis.record,
            evidenceIds: evidence.slice(0, 200),
            evidenceCount: evidence.length,
            evidenceTruncated: evidence.length > 200,
          },
        };
      }),
      bindings: Array.from(bindings),
      reviews: Array.from(reviews),
    };
  });
}
export async function behaviorDaySources(scope: BehaviorScope, userId: string, date: string) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const directory = await tx`select id from iam_users where tenant_id=${scope.tenantId}
   and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${userId} and active=true`;
    if (directory.length !== 1) throw new Error("BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND");
    const raw = await tx`select device_id,local_actor,user_id,source_proof_event_id from behavior_actor_bindings
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and user_id=${userId}`;
    const bindings: ActorBinding[] = raw.map((b) => ({
      ...scope,
      deviceId: String(b.device_id),
      localActor: String(b.local_actor),
      userId: String(b.user_id),
      verified: Boolean(b.source_proof_event_id),
    }));
    const events = await tx<{ record: BehaviorSourceEvent }[]>`select e.record from telemetry_events e
   join behavior_actor_bindings b on b.tenant_id=e.tenant_id and b.organization_id=e.organization_id and b.environment_id=e.environment_id
    and b.device_id=e.record->>'deviceId' and b.local_actor=e.record->>'userId'
   where e.tenant_id=${scope.tenantId} and e.organization_id=${scope.organizationId} and e.environment_id=${scope.environmentId}
    and b.user_id=${userId} and e.occurred_at >= ${date}::date at time zone 'UTC'
    and e.occurred_at < (${date}::date+1) at time zone 'UTC' order by e.occurred_at,e.id limit 100001`;
    if (events.length > 100000) throw new Error("BEHAVIOR_DAY_EVENT_BUDGET_EXCEEDED");
    const coverage = await tx<
      {
        record: DayCoverage & {
          receipt?: StoredCoverageReceipt;
          sourceEventId: string;
          receiptHash: string;
          sourceProof?: unknown;
        };
      }[]
    >`select record from behavior_coverage_evidence
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
    and user_id=${userId} and end_utc > ${date}::date at time zone 'UTC'
    and start_utc < (${date}::date+1) at time zone 'UTC' order by start_utc limit 100001`;
    if (coverage.length > 100000) throw new Error("BEHAVIOR_COVERAGE_BUDGET_EXCEEDED");
    for (const row of coverage)
      if (row.record.receipt) assertNativeCoverageProof(row.record.receipt, row.record.sourceProof);
    const history = await tx<
      { record: { row: DailyBehaviorRow }; input_sha256: string }[]
    >`select record,input_sha256 from (select distinct on (analysis_date) record,input_sha256,analysis_date from behavior_daily_inputs
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
    and user_id=${userId} and analysis_date < ${date}::date order by analysis_date desc,created_at desc,input_sha256) latest where record#>>'{row,observed}'='true' order by analysis_date desc limit 30`;
    return {
      bindings,
      events: events.map((r) => r.record),
      coverage: [...new Set(bindings.filter((b) => b.verified).map((b) => b.deviceId))].flatMap((deviceId) =>
        coverageForDay(
          scope,
          userId,
          deviceId,
          date,
          coverage
            .filter((r) => r.record.deviceId === deviceId && r.record.receipt)
            .map((r) => ({ ...r.record.receipt!, eventId: r.record.sourceEventId, receiptHash: r.record.receiptHash })),
        ),
      ),
      history: history.map((r) => r.record.row),
      historyInputs: history.map((r) => r.input_sha256),
    };
  });
}
export async function recordBehaviorPreparation(
  scope: BehaviorScope,
  input: {
    id: string;
    userId: string;
    date: string;
    modelSha256: string;
    inputSha256: string;
    dailyInputSha256: string;
    daily: JsonRecord;
    analysis: JsonRecord;
    ready: boolean;
  },
) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    await tx`insert into behavior_daily_inputs(tenant_id,organization_id,environment_id,user_id,analysis_date,input_sha256,record)
   values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.userId},${input.date},${input.dailyInputSha256},${tx.json(jsonValue(input.daily))})
   on conflict do nothing`;
    await tx`insert into behavior_analyses(tenant_id,organization_id,environment_id,id,user_id,analysis_date,model_sha256,input_sha256,state,record)
   values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.id},${input.userId},${input.date},
    ${input.modelSha256},${input.inputSha256},${input.ready ? "pending" : "blocked"},${tx.json(jsonValue(input.analysis))}) on conflict do nothing`;
    if (input.ready)
      await tx`insert into behavior_schedule_index(tenant_id,organization_id,environment_id,job_id)
   values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.id}) on conflict do nothing`;
    const rows = await tx<
      Stored[]
    >`select id,state,record,user_id,analysis_date::text,updated_at::text from behavior_analyses
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${input.id}`;
    return rows[0];
  });
}
export async function claimBehaviorAnalysis(scope: BehaviorScope, id: string) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const token = randomUUID();
    const rows = await tx<Stored[]>`update behavior_analyses set state='running',attempt_token=${token},
    lease_until=clock_timestamp()+interval '60 seconds',attempt_count=attempt_count+1,updated_at=clock_timestamp()
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${id}
    and (state='pending' or (state='running' and lease_until<clock_timestamp())) returning id,state,record,user_id,analysis_date::text,updated_at::text`;
    return rows[0] ? { token, analysis: rows[0] } : null;
  });
}
export async function finishBehaviorAnalysis(
  scope: BehaviorScope,
  id: string,
  token: string,
  result: JsonRecord,
  failed: boolean,
) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const rows = await tx`update behavior_analyses set state=${failed ? "failed" : "completed"},
    record=record || ${tx.json(jsonValue(result))}::jsonb,lease_until=null,updated_at=clock_timestamp()
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
    and id=${id} and state='running' and attempt_token=${token} and lease_until>clock_timestamp() returning id`;
    if (rows.length !== 1) throw new Error("BEHAVIOR_STALE_ATTEMPT");
    await tx`update behavior_schedule_index set done=true where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
    and environment_id=${scope.environmentId} and job_id=${id}`;
  });
}
export async function appendBehaviorReview(
  scope: BehaviorScope,
  analysisId: string,
  reviewerId: string,
  disposition: string,
  note: string,
) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const id = randomUUID();
    await tx`insert into behavior_review_events(tenant_id,organization_id,environment_id,id,analysis_id,reviewer_id,disposition,note)
   values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${id},${analysisId},${reviewerId},${disposition},${note})`;
    return { id };
  });
}
export async function getBehaviorAnalysis(scope: BehaviorScope, id: string) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const rows = await tx<
      Stored[]
    >`select id,state,record,user_id,analysis_date::text,updated_at::text from behavior_analyses
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${id}`;
    return rows[0] ?? null;
  });
}

/** Bounded catch-up candidates; the same source validation as manual preparation decides readiness. */
export async function eligibleBehaviorUserDays(scope: BehaviorScope) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const rows = await tx<{ user_id: string; analysis_date: string }[]>`select distinct b.user_id,
      (e.occurred_at at time zone 'UTC')::date::text as analysis_date from behavior_actor_bindings b
      join iam_users u on u.id=b.user_id and u.tenant_id=b.tenant_id and u.organization_id=b.organization_id and u.environment_id=b.environment_id and u.active
      join telemetry_events e on e.tenant_id=b.tenant_id and e.organization_id=b.organization_id and e.environment_id=b.environment_id
        and e.record->>'deviceId'=b.device_id and e.record->>'userId'=b.local_actor
      where b.tenant_id=${scope.tenantId} and b.organization_id=${scope.organizationId} and b.environment_id=${scope.environmentId}
      and b.source_proof_event_id is not null and e.truth_state in ('provider_observed','partial')
      and e.occurred_at >= clock_timestamp()-interval '31 days' and e.occurred_at < date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC'
      and not exists(select 1 from behavior_analyses a where a.tenant_id=b.tenant_id and a.organization_id=b.organization_id and a.environment_id=b.environment_id
        and a.user_id=b.user_id and a.analysis_date=(e.occurred_at at time zone 'UTC')::date and a.state in ('pending','running','completed'))
      order by analysis_date,b.user_id limit 20`;
    return Array.from(rows);
  });
}
