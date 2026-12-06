import "server-only";
import { randomUUID } from "node:crypto";
import { getPostgresClient, getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk/client";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { BehaviorScope, DailyBehaviorRow } from "@/lib/behavior-intelligence/features";
import type { ActorBinding, BehaviorSourceEvent, DayCoverage } from "@/lib/behavior-intelligence/telemetry";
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
    const bindings = await tx`select device_id,local_actor,user_id,verified_by from behavior_actor_bindings
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} order by device_id,user_id limit 500`;
    const reviews =
      await tx`select id,analysis_id,reviewer_id,disposition,note,created_at::text from behavior_review_events
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
   order by created_at desc limit 100`;
    return {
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
    const raw = await tx`select device_id,local_actor,user_id from behavior_actor_bindings
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId} and user_id=${userId}`;
    const bindings: ActorBinding[] = raw.map((b) => ({
      ...scope,
      deviceId: String(b.device_id),
      localActor: String(b.local_actor),
      userId: String(b.user_id),
      verified: true,
    }));
    const events = await tx<{ record: BehaviorSourceEvent }[]>`select e.record from telemetry_events e
   join behavior_actor_bindings b on b.tenant_id=e.tenant_id and b.organization_id=e.organization_id and b.environment_id=e.environment_id
    and b.device_id=e.record->>'deviceId' and b.local_actor=e.record->>'userId'
   where e.tenant_id=${scope.tenantId} and e.organization_id=${scope.organizationId} and e.environment_id=${scope.environmentId}
    and b.user_id=${userId} and e.occurred_at >= ${date}::date at time zone 'UTC'
    and e.occurred_at < (${date}::date+1) at time zone 'UTC' order by e.occurred_at,e.id limit 100001`;
    if (events.length > 100000) throw new Error("BEHAVIOR_DAY_EVENT_BUDGET_EXCEEDED");
    const coverage = await tx<{ record: DayCoverage }[]>`select record from behavior_coverage_evidence
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
    and user_id=${userId} and start_utc <= ${date}::date at time zone 'UTC'
    and end_utc >= (${date}::date+1) at time zone 'UTC'`;
    const history = await tx<
      { record: { row: DailyBehaviorRow }; input_sha256: string }[]
    >`select record,input_sha256 from (select distinct on (analysis_date) record,input_sha256,analysis_date from behavior_daily_inputs
   where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
    and user_id=${userId} and analysis_date < ${date}::date order by analysis_date desc,created_at desc,input_sha256) latest where record#>>'{row,observed}'='true' order by analysis_date desc limit 30`;
    return {
      bindings,
      events: events.map((r) => r.record),
      coverage: coverage.map((r) => r.record),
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
export async function dueBehaviorJobs() {
  const rows =
    await getPostgresSchedulerClient()`select tenant_id,organization_id,environment_id,job_id from behavior_schedule_index
  where not done and available_at<=clock_timestamp() order by available_at limit 1`;
  return rows.map((r) => ({
    scope: {
      tenantId: String(r.tenant_id),
      organizationId: String(r.organization_id),
      environmentId: String(r.environment_id),
    },
    id: String(r.job_id),
  }));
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
export async function bindBehaviorActor(
  scope: BehaviorScope,
  deviceId: string,
  localActor: string,
  userId: string,
  reviewerId: string,
) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const user =
      await tx`select id from iam_users where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
   and environment_id=${scope.environmentId} and id=${userId} and active`;
    if (user.length !== 1) throw new Error("BEHAVIOR_DIRECTORY_IDENTITY_NOT_FOUND");
    const rows =
      await tx`insert into behavior_actor_bindings(tenant_id,organization_id,environment_id,device_id,local_actor,user_id,verified_by)
   values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${deviceId},${localActor},${userId},${reviewerId})
   on conflict do nothing returning device_id`;
    if (rows.length !== 1) throw new Error("BEHAVIOR_ACTOR_ALREADY_BOUND");
    return { deviceId, userId };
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

/** Only closed UTC days with native observations, active identities and full provider coverage are eligible. */
export async function eligibleBehaviorUserDays(scope: BehaviorScope) {
  return withRlsScope(getPostgresClient(), scope, async (tx) => {
    const rows = await tx<
      { user_id: string; analysis_date: string }[]
    >`with day as (select ((clock_timestamp() at time zone 'UTC')::date-1) as d)
   select distinct b.user_id,day.d::text as analysis_date from behavior_actor_bindings b cross join day
   join iam_users u on u.id=b.user_id and u.tenant_id=b.tenant_id and u.organization_id=b.organization_id and u.environment_id=b.environment_id and u.active
   where b.tenant_id=${scope.tenantId} and b.organization_id=${scope.organizationId} and b.environment_id=${scope.environmentId}
   and exists(select 1 from telemetry_events e where e.tenant_id=b.tenant_id and e.organization_id=b.organization_id and e.environment_id=b.environment_id
    and e.record->>'deviceId'=b.device_id and e.record->>'userId'=b.local_actor
    and e.truth_state='provider_observed' and e.occurred_at>=day.d at time zone 'UTC' and e.occurred_at<(day.d+1) at time zone 'UTC')
   and not exists(select 1 from behavior_actor_bindings all_b cross join unnest(array['logon_events','file_events','device_events']) category
    where all_b.tenant_id=b.tenant_id and all_b.organization_id=b.organization_id and all_b.environment_id=b.environment_id and all_b.user_id=b.user_id
    and not exists(select 1 from behavior_coverage_evidence c where c.tenant_id=b.tenant_id and c.organization_id=b.organization_id and c.environment_id=b.environment_id
     and c.user_id=b.user_id and c.device_id=all_b.device_id and c.category=category and c.state='complete'
     and c.start_utc<=day.d at time zone 'UTC' and c.end_utc>=(day.d+1) at time zone 'UTC' and jsonb_array_length(c.record->'evidenceIds')>0))
   and not exists(select 1 from behavior_daily_inputs prior where prior.tenant_id=b.tenant_id and prior.organization_id=b.organization_id and prior.environment_id=b.environment_id
    and prior.user_id=b.user_id and prior.analysis_date=day.d)
   order by b.user_id limit 1`;
    return Array.from(rows);
  });
}
