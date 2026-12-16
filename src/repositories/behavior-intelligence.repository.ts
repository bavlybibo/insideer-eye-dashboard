import "server-only";
import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { getPostgresClient } from "@/repositories/postgres-insider-risk/client";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { BehaviorScope, DailyBehaviorRow } from "@/lib/behavior-intelligence/features";
import type { ActorBinding, BehaviorSourceEvent, DayCoverage } from "@/lib/behavior-intelligence/telemetry";
import { assertBehaviorActorProof } from "@/lib/behavior-intelligence/actor-proof";
import type { ExperimentalWindow, ExperimentalCoverageEvidence } from "@/lib/behavior-intelligence/experimental-window";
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
function analysisView(analysis: Stored) {
  const evidence = Array.isArray(analysis.record.evidenceIds) ? analysis.record.evidenceIds : [];
  const { sourceEventIds: _sourceEventIds, coverageReceipts: _coverageReceipts, ...visibleRecord } = analysis.record;
  return {
    ...analysis,
    record: {
      ...visibleRecord,
      evidenceIds: evidence.slice(0, 200),
      evidenceCount: evidence.length,
      evidenceTruncated: evidence.length > 200,
    },
  };
}
export async function behaviorWorkspace(scope: BehaviorScope, summaryOnly = false) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const analyses = await tx<
      Stored[]
    >`select id,state,record,user_id,analysis_date::text,updated_at::text from behavior_analyses
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
   order by analysis_date desc,updated_at desc limit 100`;
    const bindings =
      await tx`select device_id,local_actor,user_id,verified_by,source_proof_event_id from behavior_actor_bindings
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
   and source_proof_event_id is not null order by device_id,user_id limit 500`;
    const reviews =
      await tx`select id,analysis_id,reviewer_id,disposition,note,created_at::text from behavior_review_events
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
   order by created_at desc limit 100`;
    if (summaryOnly) return {
      actors: [], coverage: [], bindings: Array.from(bindings),
      reviews: reviews.map(({analysis_id, created_at, disposition}) => ({analysis_id, created_at, disposition})),
      analyses: analyses.map(({record, ...row}) => ({
        ...row, record: { provenance: record.provenance, prediction: record.prediction },
      })),
    };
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
      analyses: analyses.map(analysisView),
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
async function experimentalIdentity(tx: Sql, scope: BehaviorScope, userId: string, deviceId: string, platform: string) {
  const directory = await tx`select id from iam_users where tenant_id=${scope.tenantId}
    and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${userId} and active=true`;
  if (directory.length !== 1) throw new Error("BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND");
  const rows = await tx<{ local_actor: string; source_proof_event_id: string; proof: BehaviorSourceEvent | null }[]>`
    select b.local_actor,b.source_proof_event_id,e.record as proof from behavior_actor_bindings b
    left join telemetry_events e on e.tenant_id=b.tenant_id and e.organization_id=b.organization_id and e.environment_id=b.environment_id
      and e.id=b.source_proof_event_id
    where b.tenant_id=${scope.tenantId} and b.organization_id=${scope.organizationId} and b.environment_id=${scope.environmentId}
      and b.user_id=${userId} and b.device_id=${deviceId}`;
  if (rows.length !== 1 || !rows[0].source_proof_event_id)
    throw new Error("BEHAVIOR_EXPERIMENT_SINGLE_VERIFIED_ACTOR_REQUIRED");
  const row = rows[0];
  assertBehaviorActorProof(scope, deviceId, row.local_actor, row.proof ?? undefined, platform);
  if (row.proof?.eventId !== row.source_proof_event_id) throw new Error("BEHAVIOR_ACTOR_SOURCE_PROOF_REQUIRED");
  return [{ ...scope, deviceId, localActor: row.local_actor, userId, verified: true }];
}
export async function recordBehaviorExperiment(
  scope: BehaviorScope,
  input: {
    id: string;
    userId: string;
    date: string;
    inputSha256: string;
    window: ExperimentalWindow;
    availableAt: string;
    analysis: JsonRecord;
  },
  platform: string,
) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    await experimentalIdentity(tx, scope, input.userId, input.window.deviceId, platform);
    // Experiments never enter behavior_daily_inputs, including when preparation is repeated.
    await tx`insert into behavior_analyses(tenant_id,organization_id,environment_id,id,user_id,analysis_date,model_sha256,input_sha256,state,record)
      values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.id},${input.userId},${input.date},
        ${String((input.analysis.model as JsonRecord).modelSha256)},${input.inputSha256},'pending',${tx.json(jsonValue(input.analysis))}) on conflict do nothing`;
    await tx`insert into behavior_schedule_index(tenant_id,organization_id,environment_id,job_id,available_at)
      values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.id},${input.availableAt}) on conflict do nothing`;
    const rows = await tx<
      Stored[]
    >`select id,state,record,user_id,analysis_date::text,updated_at::text from behavior_analyses
      where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${input.id}`;
    return rows[0] ? analysisView(rows[0]) : undefined;
  });
}
export async function behaviorWindowSources(
  scope: BehaviorScope,
  userId: string,
  window: ExperimentalWindow,
  platform: string,
) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const bindings = await experimentalIdentity(tx, scope, userId, window.deviceId, platform);
    const history = await tx`select 1 from behavior_daily_inputs where tenant_id=${scope.tenantId}
      and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and user_id=${userId}
      and analysis_date < ${window.startUtc.slice(0, 10)}::date and record#>>'{row,observed}'='true' limit 1`;
    if (history.length) throw new Error("BEHAVIOR_EXPERIMENT_OBSERVED_HISTORY_UNSUPPORTED");
    const events = await tx<{ record: BehaviorSourceEvent }[]>`select record from telemetry_events
      where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
      and record->>'deviceId'=${window.deviceId} and record->>'userId'=${bindings[0].localActor}
      and occurred_at >= ${window.startUtc}::timestamptz and occurred_at < ${window.endUtc}::timestamptz
      order by occurred_at,id limit 100001`;
    if (events.length > 100000) throw new Error("BEHAVIOR_WINDOW_EVENT_BUDGET_EXCEEDED");
    const coverage = await tx<
      ExperimentalCoverageEvidence[]
    >`select c.record,e.record as source from behavior_coverage_evidence c
      left join telemetry_events e on e.tenant_id=c.tenant_id and e.organization_id=c.organization_id and e.environment_id=c.environment_id
        and e.id=c.record->>'sourceEventId'
      where c.tenant_id=${scope.tenantId} and c.organization_id=${scope.organizationId} and c.environment_id=${scope.environmentId}
      and c.user_id=${userId} and c.device_id=${window.deviceId}
      and c.end_utc > ${window.startUtc}::timestamptz and c.start_utc < ${window.endUtc}::timestamptz
      order by c.start_utc,c.id limit 100001`;
    if (coverage.length > 100000) throw new Error("BEHAVIOR_COVERAGE_BUDGET_EXCEEDED");
    return { bindings, events: events.map((r) => r.record), coverage: Array.from(coverage), hasObservedHistory: false };
  });
}
export async function claimBehaviorAnalysis(scope: BehaviorScope, id: string) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const token = randomUUID();
    const rows = await tx<Stored[]>`update behavior_analyses set state='running',attempt_token=${token},
    lease_until=clock_timestamp()+interval '60 seconds',attempt_count=attempt_count+1,updated_at=clock_timestamp()
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and id=${id}
    and (record->>'provenance' is distinct from 'experimental_native_window' or
      ((record#>>'{window,endUtc}')::timestamptz<=clock_timestamp() and exists (
        select 1 from behavior_schedule_index s where s.tenant_id=behavior_analyses.tenant_id
          and s.organization_id=behavior_analyses.organization_id and s.environment_id=behavior_analyses.environment_id
          and s.job_id=behavior_analyses.id and not s.done and s.available_at<=clock_timestamp())))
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
    const rows = await tx<{ user_id: string; analysis_date: string }[]>`with observed as materialized (
      select b.user_id, (e.occurred_at at time zone 'UTC')::date as day, max(e.created_at) as received
      from behavior_actor_bindings b
      join iam_users u on u.id=b.user_id and u.tenant_id=b.tenant_id and u.organization_id=b.organization_id and u.environment_id=b.environment_id and u.active
      join telemetry_events e on e.tenant_id=b.tenant_id and e.organization_id=b.organization_id and e.environment_id=b.environment_id
        and e.record->>'deviceId'=b.device_id and e.record->>'userId'=b.local_actor
      where b.tenant_id=${scope.tenantId} and b.organization_id=${scope.organizationId} and b.environment_id=${scope.environmentId}
      and b.source_proof_event_id is not null and e.truth_state in ('provider_observed','partial')
      and e.occurred_at >= ((now() at time zone 'UTC')::date - 31) at time zone 'UTC'
      and e.occurred_at < (now() at time zone 'UTC')::date at time zone 'UTC' and e.simulated_scenario_id is null
      group by b.user_id, (e.occurred_at at time zone 'UTC')::date
    )
    select distinct b.user_id,b.day::text as analysis_date from observed b
    where not exists(select 1 from behavior_analyses a where a.tenant_id=${scope.tenantId}
        and a.organization_id=${scope.organizationId} and a.environment_id=${scope.environmentId}
        and a.user_id=b.user_id and a.analysis_date=b.day
        and a.record->>'provenance' is distinct from 'experimental_native_window'
        and (a.state in ('pending','running','completed') or (a.state in ('blocked','failed') and a.updated_at >= b.received)))
    order by analysis_date,b.user_id limit 20`;
    return Array.from(rows);
  });
}
