import "server-only";

import { getPostgresClient, getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import { dbClock } from "@/repositories/postgres-insider-risk/db-clock";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import { runHuntingQuery } from "@/services/agent-hunting.service";
import { authenticatePlatformScheduler } from "@/services/platform/scheduler-auth";
import type { HuntingQueryInput } from "@/types/agent-control-plane";
import type { HuntingSchedule, HuntingScheduleCreateInput } from "@/types/soc";
import type { EntityScope } from "@/types/tenancy";

type SavedQueryRow = { id: string; owner_id: string; query: HuntingQueryInput };
type DueLease = { schedule_id: string; tenant_id: string; organization_id: string; environment_id: string; lease_id: string };

export const authenticateScheduledHuntRunner = authenticatePlatformScheduler;

function assertCadence(cadenceMinutes: number) {
  if (!Number.isInteger(cadenceMinutes) || cadenceMinutes < 60 || cadenceMinutes > 10080) {
    throw new Error("Scheduled hunt cadence must be between 60 and 10080 minutes.");
  }
}

function cadenceMs(cadenceMinutes: number) {
  assertCadence(cadenceMinutes);
  return cadenceMinutes * 60_000;
}

export async function listHuntingSchedules(scope: EntityScope, actorId: string) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{
    id:string;saved_query_id:string;owner_id:string;state:HuntingSchedule["state"];cadence_minutes:number;next_run_at:string;
    last_run_at:string|null;last_state:HuntingSchedule["lastState"]|null;failure_count:number;created_at:string;updated_at:string;
  }[]>`
    select id,saved_query_id,owner_id,state,cadence_minutes,next_run_at,last_run_at,last_state,failure_count,created_at,updated_at
    from hunting_schedules
    where owner_id=${actorId} or exists (
      select 1 from hunting_saved_queries h where h.id=hunting_schedules.saved_query_id and h.visibility='team'
    )
    order by updated_at desc limit 250
  `);
  return rows.map((row)=>({...scope,id:row.id,savedQueryId:row.saved_query_id,ownerId:row.owner_id,state:row.state,cadenceMinutes:row.cadence_minutes,nextRunAt:row.next_run_at,lastRunAt:row.last_run_at??undefined,lastState:row.last_state??undefined,failureCount:row.failure_count,createdAt:row.created_at,updatedAt:row.updated_at} satisfies HuntingSchedule));
}

export async function createHuntingSchedule(scope: EntityScope, actorId: string, input: HuntingScheduleCreateInput, correlationId: string) {
  assertCadence(input.cadenceMinutes);
  const sql = getPostgresClient();
  const record = await withRlsScope(sql, scope, async (tx) => {
    const saved = await tx<SavedQueryRow[]>`select id,owner_id,query from hunting_saved_queries where id=${input.savedQueryId} and (owner_id=${actorId} or visibility='team') limit 1`;
    if (!saved[0]) throw new Error("Saved hunt was not found in the current scope.");
    const timing = await dbClock(tx).nowAndAfterMilliseconds(cadenceMs(input.cadenceMinutes));
    const created: HuntingSchedule = {
      ...scope,
      id: createAgentControlPlaneId("hunt_schedule"),
      savedQueryId: input.savedQueryId,
      ownerId: actorId,
      state: input.enabled === false ? "paused" : "enabled",
      cadenceMinutes: input.cadenceMinutes,
      nextRunAt: timing.scheduledAt,
      failureCount: 0,
      createdAt: timing.now,
      updatedAt: timing.now,
    };
    await tx`insert into hunting_schedules(tenant_id,organization_id,environment_id,id,saved_query_id,owner_id,state,cadence_minutes,next_run_at,failure_count,created_at,updated_at,record)
      values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${created.id},${created.savedQueryId},${actorId},${created.state},${created.cadenceMinutes},${created.nextRunAt},0,${timing.now},${timing.now},${tx.json(created)})`;
    await tx`insert into hunting_schedule_index(schedule_id,tenant_id,organization_id,environment_id,state,next_run_at,updated_at)
      values(${created.id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${created.state},${created.nextRunAt},${timing.now})`;
    return created;
  });
  await auditAgentControlPlaneEvent({...scope,type:"agent.hunting.schedule.created",actorId,actorType:"user",targetId:record.id,correlationId,outcome:"success",details:{savedQueryId:record.savedQueryId,cadenceMinutes:record.cadenceMinutes}});
  return record;
}

async function executeSchedule(scope: EntityScope, scheduleId: string, leaseId?: string) {
  const sql = getPostgresClient();
  const row = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<(SavedQueryRow&{cadence_minutes:number})[]>`select s.saved_query_id id,s.owner_id,s.cadence_minutes,h.query from hunting_schedules s join hunting_saved_queries h on h.id=s.saved_query_id where s.id=${scheduleId} and s.state='enabled' limit 1`;
    if (!rows[0]) {
      await tx`update hunting_schedule_index set state='paused',lease_id=null,lease_until=null,updated_at=now() where schedule_id=${scheduleId}`;
      return undefined;
    }
    if (leaseId) {
      const leases = await tx<{ok:boolean}[]>`select (lease_id=${leaseId} and lease_until>now()) ok from hunting_schedule_index where schedule_id=${scheduleId}`;
      if (!leases[0]?.ok) return undefined;
    }
    return rows[0];
  });
  if (!row) return { state: "skipped" as const };

  const runId = createAgentControlPlaneId("hunt_schedule_run");
  const startedAt = await withRlsScope(sql, scope, async (tx) => {
    const value = await dbClock(tx).nowIso();
    await tx`insert into hunting_schedule_runs(tenant_id,organization_id,environment_id,id,schedule_id,state,started_at,record)
      values(${scope.tenantId},${scope.organizationId},${scope.environmentId},${runId},${scheduleId},'running',${value},${tx.json({scheduleId,startedAt:value,actorId:row.owner_id})})`;
    return value;
  });

  try {
    const result = await runHuntingQuery(scope,row.query,row.owner_id,createAgentControlPlaneId("scheduled_hunt"),row.id);
    if (result.coverage.completeness !== "complete") throw new Error(`HUNT_QUERY_INCOMPLETE: scheduled hunt requires complete declared coverage (${result.coverage.reasons.join(", ")}).`);
    await withRlsScope(sql, scope, async (tx) => {
      const timing = await dbClock(tx).nowAndAfterMilliseconds(cadenceMs(row.cadence_minutes));
      await tx`update hunting_schedule_runs set hunting_run_id=${result.audit.id},state='completed',row_count=${result.rows.length},duration_ms=${result.audit.durationMs},finished_at=${timing.now},record=${tx.json({scheduleId,huntingRunId:result.audit.id,rowCount:result.rows.length,durationMs:result.audit.durationMs,startedAt,finishedAt:timing.now})} where id=${runId}`;
      await tx`update hunting_schedules set last_run_at=${timing.now},last_state='completed',failure_count=0,next_run_at=${timing.scheduledAt},updated_at=${timing.now} where id=${scheduleId}`;
      await tx`update hunting_schedule_index set state='enabled',next_run_at=${timing.scheduledAt},lease_id=null,lease_until=null,updated_at=${timing.now} where schedule_id=${scheduleId}`;
    });
    return { state: "completed" as const, rowCount: result.rows.length };
  } catch (error) {
    const failureReason = error instanceof Error ? error.message.slice(0,1000) : "Scheduled hunt failed.";
    await withRlsScope(sql, scope, async (tx) => {
      const timing = await dbClock(tx).nowAndAfterMilliseconds(cadenceMs(row.cadence_minutes));
      await tx`update hunting_schedule_runs set state='failed',failure_reason=${failureReason},finished_at=${timing.now},record=${tx.json({scheduleId,startedAt,finishedAt:timing.now,failureReason})} where id=${runId}`;
      await tx`update hunting_schedules set last_run_at=${timing.now},last_state='failed',failure_count=failure_count+1,next_run_at=${timing.scheduledAt},updated_at=${timing.now} where id=${scheduleId}`;
      await tx`update hunting_schedule_index set state='enabled',next_run_at=${timing.scheduledAt},lease_id=null,lease_until=null,updated_at=${timing.now} where schedule_id=${scheduleId}`;
    });
    return { state: "failed" as const, failureReason };
  }
}

export async function updateHuntingSchedule(scope: EntityScope, actorId: string, scheduleId: string, input:{state?:HuntingSchedule["state"];cadenceMinutes?:number}, correlationId:string) {
  const sql = getPostgresClient();
  const result = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{owner_id:string;cadence_minutes:number;state:HuntingSchedule["state"]}[]>`select owner_id,cadence_minutes,state from hunting_schedules where id=${scheduleId} limit 1`;
    const current = rows[0];
    if (!current) throw new Error("Scheduled hunt was not found.");
    if (current.owner_id !== actorId) throw new Error("Only the schedule owner can change this scheduled hunt.");
    const cadenceMinutes = input.cadenceMinutes ?? current.cadence_minutes;
    assertCadence(cadenceMinutes);
    const state = input.state ?? current.state;
    const timing = state === "enabled"
      ? await dbClock(tx).nowAndAfterMilliseconds(cadenceMs(cadenceMinutes))
      : { now: await dbClock(tx).nowIso(), scheduledAt: undefined };
    const nextRunAt = timing.scheduledAt ?? timing.now;
    await tx`update hunting_schedules set state=${state},cadence_minutes=${cadenceMinutes},next_run_at=${nextRunAt},updated_at=${timing.now},record=record||${tx.json({state,cadenceMinutes,nextRunAt,updatedAt:timing.now})} where id=${scheduleId}`;
    await tx`update hunting_schedule_index set state=${state},next_run_at=${nextRunAt},lease_id=null,lease_until=null,updated_at=${timing.now} where schedule_id=${scheduleId}`;
    return {state,cadenceMinutes,nextRunAt,updatedAt:timing.now};
  });
  await auditAgentControlPlaneEvent({...scope,type:"agent.hunting.schedule.updated",actorId,actorType:"user",targetId:scheduleId,correlationId,outcome:"success",details:{state:result.state,cadenceMinutes:result.cadenceMinutes}});
  return {id:scheduleId,...result};
}

export async function deleteHuntingSchedule(scope: EntityScope, actorId: string, scheduleId: string, correlationId: string) {
  const sql = getPostgresClient();
  await withRlsScope(sql, scope, async (tx) => {
    const rows=await tx<{owner_id:string}[]>`select owner_id from hunting_schedules where id=${scheduleId} limit 1`;
    if (!rows[0]) throw new Error("Scheduled hunt was not found.");
    if (rows[0].owner_id !== actorId) throw new Error("Only the schedule owner can delete this scheduled hunt.");
    await tx`delete from hunting_schedule_index where schedule_id=${scheduleId}`;
    await tx`delete from hunting_schedules where id=${scheduleId}`;
  });
  await auditAgentControlPlaneEvent({...scope,type:"agent.hunting.schedule.deleted",actorId,actorType:"user",targetId:scheduleId,correlationId,outcome:"success",details:{}});
  return {id:scheduleId,deleted:true};
}

async function claimDueSchedules(limit:number) {
  const scheduler = getPostgresSchedulerClient();
  const leaseId = `hunt_lease_${crypto.randomUUID()}`;
  const bounded = Math.max(1,Math.min(limit,100));
  return scheduler.begin(async (tx) => {
    const due = await tx<{schedule_id:string;tenant_id:string;organization_id:string;environment_id:string}[]>`select schedule_id,tenant_id,organization_id,environment_id from hunting_schedule_index where state='enabled' and next_run_at<=now() and (lease_until is null or lease_until<=now()) order by next_run_at asc for update skip locked limit ${bounded}`;
    if (!due.length) return [] as DueLease[];
    const ids = due.map((entry) => entry.schedule_id);
    await tx`update hunting_schedule_index set lease_id=${leaseId},lease_until=now()+interval '5 minutes',updated_at=now() where schedule_id=any(${ids}::text[])`;
    return due.map((entry) => ({...entry,lease_id:leaseId}));
  });
}

export async function runDueHuntingSchedules(limit=25) {
  const due = await claimDueSchedules(limit);
  const output = [];
  for (const row of due) {
    const scope: EntityScope = {tenantId:row.tenant_id,organizationId:row.organization_id,environmentId:row.environment_id};
    output.push({scheduleId:row.schedule_id,...(await executeSchedule(scope,row.schedule_id,row.lease_id))});
  }
  const scheduler = getPostgresSchedulerClient();
  const clockRows = await scheduler<{value:string}[]>`select now()::text as value`;
  return {observedAt: clockRows[0]?.value, due:due.length, results:output};
}
