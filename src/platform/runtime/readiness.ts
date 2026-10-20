import "server-only";

import schemaHead from "../../../database/schema-head.json";
import { countLocalBreakGlassAccounts } from "@/lib/auth/provider";
import { getTenantAuthRegistry } from "@/lib/auth/tenant-context";
import { getPostgresClient, getPostgresReadClient, getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";

const REQUIRED_MIGRATION = schemaHead.latestMigration;

type CheckState = "ready" | "attention" | "blocked";

type RuntimeCheck = {
  id: string;
  state: CheckState;
  detail: string;
};

type RuntimeRow = {
  current_user: string;
  runtime_super: boolean;
  runtime_bypass: boolean;
  in_recovery: boolean;
  version: string;
};

type RlsSummaryRow = {
  scoped_tables: number;
  force_rls_tables: number;
  policy_backed_tables: number;
};

type RuntimeInstanceRow = {
  instance_id: string;
  release_version: string;
  hostname: string;
  last_seen_at: string;
  metadata: { state?: string } | null;
};

function integer(name: string, fallback: number, minimum: number, maximum: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isInteger(value) && value >= minimum && value <= maximum ? value : fallback;
}

function topology() {
  return process.env.DEPLOYMENT_TOPOLOGY === "external-ha" ? "external-ha" as const : "single-node" as const;
}

function instanceId() {
  return process.env.PLATFORM_INSTANCE_ID?.trim() || `unidentified-${process.pid}`;
}

function releaseVersion() {
  return process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "0.63.3-r13.5-product-language-states";
}

export async function getRuntimeReadinessEvidence(options: { recordHeartbeat?: boolean } = {}) {
  const checks: RuntimeCheck[] = [];
  const sql = getPostgresClient();
  const [runtimeRows, migrationRows, rlsRows] = await Promise.all([
    sql<RuntimeRow[]>`
      select current_user,
        coalesce((select rolsuper from pg_roles where rolname=current_user),true) runtime_super,
        coalesce((select rolbypassrls from pg_roles where rolname=current_user),true) runtime_bypass,
        pg_is_in_recovery() in_recovery,
        current_setting('server_version') version
    `,
    sql<{ exists: boolean }[]>`
      select exists(select 1 from schema_migrations where filename=${REQUIRED_MIGRATION}) exists
    `,
    sql<RlsSummaryRow[]>`
      select
        count(*)::int scoped_tables,
        count(*) filter (where c.relrowsecurity and c.relforcerowsecurity)::int force_rls_tables,
        count(*) filter (where exists(
          select 1 from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname
        ))::int policy_backed_tables
      from platform_table_classification pc
      join pg_class c on c.relname=pc.table_name
      join pg_namespace n on n.oid=c.relnamespace and n.nspname=current_schema()
      where pc.scope_class in ('tenant','organization','environment')
    `,
  ]);

  const runtime = runtimeRows[0];
  const rls = rlsRows[0] ?? { scoped_tables: 0, force_rls_tables: 0, policy_backed_tables: 0 };
  const roleReady = Boolean(runtime && !runtime.runtime_super && !runtime.runtime_bypass);
  checks.push({
    id: "runtime-role",
    state: roleReady ? "ready" : "blocked",
    detail: runtime ? `${runtime.current_user}: NOSUPERUSER=${!runtime.runtime_super} NOBYPASSRLS=${!runtime.runtime_bypass}` : "Runtime database role could not be resolved.",
  });

  const primaryReady = Boolean(runtime && !runtime.in_recovery);
  checks.push({ id: "primary", state: primaryReady ? "ready" : "blocked", detail: primaryReady ? "Runtime connection is attached to the PostgreSQL primary." : "Runtime connection is attached to a replica or primary state is unknown." });

  const migrationReady = Boolean(migrationRows[0]?.exists);
  checks.push({ id: "migration", state: migrationReady ? "ready" : "blocked", detail: migrationReady ? `Migration ${REQUIRED_MIGRATION} is applied.` : `Migration ${REQUIRED_MIGRATION} is not applied.` });

  const rlsReady = rls.scoped_tables > 0 && rls.force_rls_tables === rls.scoped_tables && rls.policy_backed_tables === rls.scoped_tables;
  checks.push({ id: "rls", state: rlsReady ? "ready" : "blocked", detail: `${rls.force_rls_tables}/${rls.scoped_tables} scoped tables FORCE RLS; ${rls.policy_backed_tables}/${rls.scoped_tables} have policies.` });

  const ownerCredentialExposed = process.env.NODE_ENV === "production" && Boolean(process.env.DATABASE_URL?.trim());
  checks.push({ id: "owner-credential-boundary", state: ownerCredentialExposed ? "blocked" : "ready", detail: ownerCredentialExposed ? "DATABASE_URL owner/migration credential is exposed to the production web runtime." : "Owner/migration credential is absent from the production web runtime." });

  if (options.recordHeartbeat !== false && migrationReady) {
    await sql`
      insert into platform_runtime_instances (instance_id,release_version,instance_role,hostname,started_at,last_seen_at,metadata)
      values (
        ${instanceId()},${releaseVersion()},'dashboard',${process.env.HOSTNAME?.trim() || "unknown"},now(),now(),
        ${sql.json({ pid: process.pid, topology: topology() })}
      )
      on conflict (instance_id) do update set
        release_version=excluded.release_version,
        hostname=excluded.hostname,
        last_seen_at=now(),
        metadata=excluded.metadata
    `;
  }

  const heartbeatTtlSeconds = integer("PLATFORM_INSTANCE_HEARTBEAT_TTL_SECONDS", 90, 15, 600);
  let runtimeInstances: RuntimeInstanceRow[] = [];
  if (migrationReady) {
    runtimeInstances = await sql<RuntimeInstanceRow[]>`
      select instance_id,release_version,hostname,last_seen_at::text,metadata
      from platform_runtime_instances
      where instance_role='dashboard'
        and last_seen_at > now() - (${heartbeatTtlSeconds} * interval '1 second')
      order by instance_id
    `;
  }
  const expectedInstances = topology() === "external-ha" ? 2 : 1;
  const instancesReady = runtimeInstances.length >= expectedInstances;
  checks.push({ id: "runtime-instances", state: instancesReady ? "ready" : "blocked", detail: `${runtimeInstances.length}/${expectedInstances} fresh dashboard instance heartbeat(s) observed.` });

  let schedulerInstances: RuntimeInstanceRow[] = [];
  if (migrationReady) {
    schedulerInstances = await sql<RuntimeInstanceRow[]>`
      select instance_id,release_version,hostname,last_seen_at::text,metadata
      from platform_runtime_instances
      where instance_role='scheduler'
        and last_seen_at > now() - (${heartbeatTtlSeconds} * interval '1 second')
      order by instance_id
    `;
  }
  const schedulerRequired = process.env.NODE_ENV === "production";
  const schedulerHealthy = schedulerInstances.some((instance) => instance.metadata?.state === "ready");
  checks.push({
    id: "scheduler",
    state: !schedulerRequired || schedulerHealthy ? "ready" : schedulerInstances.length ? "attention" : "blocked",
    detail: schedulerRequired
      ? `${schedulerInstances.length} fresh scheduler heartbeat(s); healthy=${schedulerHealthy}.`
      : "Scheduler heartbeat is optional outside the production runtime.",
  });

  let recoveryBacklog = 0;
  if (migrationReady) {
    try {
      const schedulerSql = getPostgresSchedulerClient();
      const rows = await schedulerSql<{ count: number }[]>`
        select count(*)::int count from telemetry_processing_recovery_index
        where state in ('pending','processing','retryable_failure','legacy_unknown')
      `;
      recoveryBacklog = rows[0]?.count ?? 0;
    } catch {
      recoveryBacklog = -1;
    }
  }
  const backlogLimit = integer("TELEMETRY_RECOVERY_BACKLOG_DEGRADED", 1000, 1, 1_000_000);
  checks.push({
    id: "telemetry-recovery-backlog",
    state: recoveryBacklog < 0 ? "blocked" : recoveryBacklog > backlogLimit ? "attention" : "ready",
    detail: recoveryBacklog < 0 ? "Telemetry recovery backlog could not be observed." : `${recoveryBacklog} recoverable item(s); degraded threshold ${backlogLimit}.`,
  });

  const oidcConfigured = Boolean(process.env.OIDC_ISSUER_URL?.trim() || process.env.AUTH_TENANT_REGISTRY_JSON?.trim());
  const breakGlassRequested = process.env.LOCAL_AUTH_BREAK_GLASS_ENABLED === "true";
  let usableBreakGlassAccounts = 0;
  if (breakGlassRequested) {
    try {
      usableBreakGlassAccounts = getTenantAuthRegistry()
        .reduce((total, context) => total + countLocalBreakGlassAccounts(context), 0);
    } catch {
      usableBreakGlassAccounts = 0;
    }
  }
  const breakGlassConfigured = breakGlassRequested && usableBreakGlassAccounts > 0;
  const authenticationRequired = process.env.NODE_ENV === "production";
  checks.push({
    id: "authentication-authority",
    state: !authenticationRequired || oidcConfigured || breakGlassConfigured ? "ready" : "blocked",
    detail: oidcConfigured
      ? "OIDC authority is configured; external availability is observed by authentication attempts."
      : breakGlassConfigured
        ? `Explicit break-glass authority is configured for ${usableBreakGlassAccounts} active scope-matched account(s).`
        : breakGlassRequested
          ? "Break-glass is enabled, but no active account matches a configured authentication tenant scope."
        : authenticationRequired ? "No authentication authority is configured." : "Authentication authority is optional outside the production runtime.",
  });

  const haReference = process.env.PLATFORM_HA_REFERENCE?.trim() || null;
  const haReferenceRequired = topology() === "external-ha";
  const haReferenceReady = !haReferenceRequired || Boolean(haReference);
  checks.push({
    id: "ha-reference",
    state: haReferenceReady ? "ready" : "blocked",
    detail: haReferenceReady
      ? (haReference ? "External HA operator reference is configured." : "HA reference is not required for single-node topology.")
      : "External HA requires PLATFORM_HA_REFERENCE to identify the operator-managed topology.",
  });

  const readUrlConfigured = Boolean(process.env.DATABASE_READ_URL?.trim());
  let replica: { configured: boolean; reachable: boolean; inRecovery: boolean | null; version: string | null } = {
    configured: readUrlConfigured,
    reachable: false,
    inRecovery: null,
    version: null,
  };
  if (readUrlConfigured) {
    try {
      const readSql = getPostgresReadClient();
      const rows = await readSql<{ in_recovery: boolean; version: string }[]>`select pg_is_in_recovery() in_recovery,current_setting('server_version') version`;
      replica = { configured: true, reachable: true, inRecovery: Boolean(rows[0]?.in_recovery), version: rows[0]?.version ?? null };
    } catch {
      replica = { configured: true, reachable: false, inRecovery: null, version: null };
    }
  }
  const replicaRequired = topology() === "external-ha";
  const replicaReady = replicaRequired ? replica.reachable && replica.inRecovery === true : true;
  checks.push({
    id: "read-replica",
    state: replicaReady ? "ready" : "blocked",
    detail: replicaRequired
      ? (replicaReady ? "Configured read connection reached a PostgreSQL standby." : "External HA requires DATABASE_READ_URL to reach a PostgreSQL standby.")
      : (readUrlConfigured ? `Optional read connection observed inRecovery=${replica.inRecovery}.` : "Read replica is optional for single-node topology."),
  });

  const criticalReady = checks.every((check) => check.state !== "blocked");
  const degraded = criticalReady && checks.some((check) => check.state === "attention");
  const haReady = topology() === "single-node" ? false : criticalReady && instancesReady && replicaReady && haReferenceReady;
  return {
    status: !criticalReady ? "unhealthy" as const : degraded ? "degraded" as const : "ready" as const,
    checkedAt: new Date().toISOString(),
    version: releaseVersion(),
    database: {
      version: runtime?.version ?? "unknown",
      role: runtime?.current_user ?? "unknown",
      primary: primaryReady,
      rls: { ...rls, ready: rlsReady },
      migration: { required: REQUIRED_MIGRATION, applied: migrationReady },
      ownerCredentialExposed,
    },
    instances: { expected: expectedInstances, observed: runtimeInstances.length, heartbeatTtlSeconds, ready: instancesReady, rows: runtimeInstances },
    scheduler: { required: schedulerRequired, observed: schedulerInstances.length, healthy: schedulerHealthy, rows: schedulerInstances },
    telemetryRecovery: { backlog: recoveryBacklog, degradedThreshold: backlogLimit },
    replica,
    ha: { topology: topology(), ready: haReady, reference: haReference },
    checks,
  };
}
