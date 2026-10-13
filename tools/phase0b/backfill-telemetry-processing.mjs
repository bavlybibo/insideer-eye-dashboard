import process from "node:process";
import postgres from "postgres";

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
};
const integer = (name, fallback, minimum, maximum) => {
  const raw = process.env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
};
const boolean = (name, fallback = false) => {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (["1", "true", "yes"].includes(raw)) return true;
  if (["0", "false", "no"].includes(raw)) return false;
  throw new Error(`${name} must be true or false.`);
};

// Phase 0B.1 deliberately requires the ordinary NOBYPASSRLS runtime credential.
// Historical backfill is executed one tenant/org/environment at a time under the same
// transaction-local RLS scope used by the application runtime.
const databaseUrl = required("DATABASE_RUNTIME_URL");
const tenantId = required("PHASE0B_BACKFILL_TENANT_ID");
const organizationId = required("PHASE0B_BACKFILL_ORGANIZATION_ID");
const environmentId = required("PHASE0B_BACKFILL_ENVIRONMENT_ID");
const since = new Date(required("PHASE0B_BACKFILL_SINCE"));
if (Number.isNaN(since.valueOf())) throw new Error("PHASE0B_BACKFILL_SINCE must be an ISO timestamp.");
const batchSize = integer("PHASE0B_BACKFILL_BATCH_SIZE", 250, 1, 1000);
const maxBatches = integer("PHASE0B_BACKFILL_MAX_BATCHES", 20, 1, 10000);
const pauseMs = integer("PHASE0B_BACKFILL_PAUSE_MS", 250, 0, 60000);
const dryRun = boolean("PHASE0B_BACKFILL_DRY_RUN", false);

const sql = postgres(databaseUrl, { max: 1, prepare: false });
let total = 0;

async function withScope(work) {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${environmentId}, true)`;
    return work(tx);
  });
}

try {
  const identity = await sql`
    select current_user as role_name,
      coalesce((select rolbypassrls from pg_roles where rolname=current_user), false) as bypass_rls,
      coalesce((select rolsuper from pg_roles where rolname=current_user), false) as superuser
  `;
  const role = identity[0];
  if (!role) throw new Error("Unable to resolve current PostgreSQL role.");
  if (role.bypass_rls || role.superuser) {
    throw new Error(`Backfill requires a NOBYPASSRLS/NOSUPERUSER runtime role; current role ${role.role_name} is too privileged.`);
  }

  const preflight = await withScope(async (tx) => {
    const rows = await tx`
      select count(*)::bigint as missing_count
      from telemetry_events t
      left join telemetry_processing_state p
        on p.tenant_id=t.tenant_id and p.event_id=t.id
      where t.tenant_id=${tenantId}
        and t.organization_id=${organizationId}
        and t.environment_id=${environmentId}
        and t.occurred_at >= ${since.toISOString()}
        and p.event_id is null
    `;
    return Number(rows[0]?.missing_count ?? 0);
  });
  console.log(JSON.stringify({
    state: "preflight",
    role: role.role_name,
    bypassRls: false,
    superuser: false,
    scope: { tenantId, organizationId, environmentId },
    since: since.toISOString(),
    missing: preflight,
    dryRun,
  }));
  if (dryRun) process.exitCode = 0;
  else {
    for (let batch = 1; batch <= maxBatches; batch += 1) {
      const inserted = await withScope(async (tx) => {
        const rows = await tx`
          select t.id as event_id, t.tenant_id, t.organization_id, t.environment_id
          from telemetry_events t
          left join telemetry_processing_state p
            on p.tenant_id=t.tenant_id and p.event_id=t.id
          where t.tenant_id=${tenantId}
            and t.organization_id=${organizationId}
            and t.environment_id=${environmentId}
            and t.occurred_at >= ${since.toISOString()}
            and p.event_id is null
          order by t.occurred_at asc, t.id asc
          limit ${batchSize}
          for update of t skip locked
        `;
        if (!rows.length) return 0;
        const now = new Date().toISOString();
        for (const row of rows) {
          await tx`
            insert into telemetry_processing_state (
              tenant_id,organization_id,environment_id,event_id,state,attempt_count,updated_at
            ) values (
              ${row.tenant_id},${row.organization_id},${row.environment_id},${row.event_id},
              'legacy_unknown',0,${now}
            ) on conflict (tenant_id,event_id) do nothing
          `;
          await tx`
            insert into telemetry_processing_recovery_index (
              tenant_id,organization_id,environment_id,event_id,state,attempt_count,available_at,updated_at
            ) values (
              ${row.tenant_id},${row.organization_id},${row.environment_id},${row.event_id},
              'legacy_unknown',0,${now},${now}
            ) on conflict (tenant_id,event_id) do nothing
          `;
        }
        return rows.length;
      });
      if (!inserted) {
        console.log(JSON.stringify({ state: "complete", batches: batch - 1, inserted: total }));
        break;
      }
      total += inserted;
      console.log(JSON.stringify({ state: "progress", batch, inserted, total }));
      if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs));
      if (batch === maxBatches) {
        console.log(JSON.stringify({ state: "bounded_stop", batches: batch, inserted: total }));
      }
    }
  }
} finally {
  await sql.end({ timeout: 5 });
}
