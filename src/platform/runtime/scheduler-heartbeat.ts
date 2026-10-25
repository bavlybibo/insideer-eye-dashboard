import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";

export type SchedulerHeartbeat = {
  instanceId: string;
  releaseVersion: string;
  state: "ready" | "degraded";
  completed: {
    huntsAndRules: number;
    integrations: number;
    telemetryRecovery: number;
  };
  error?: string;
};

export async function recordSchedulerHeartbeat(heartbeat: SchedulerHeartbeat) {
  const sql = getPostgresClient();
  await sql`
    insert into platform_runtime_instances (
      instance_id,release_version,instance_role,hostname,started_at,last_seen_at,metadata
    ) values (
      ${heartbeat.instanceId},${heartbeat.releaseVersion},'scheduler',
      ${process.env.HOSTNAME?.trim() || "unknown"},now(),now(),
      ${sql.json({ state: heartbeat.state, completed: heartbeat.completed, error: heartbeat.error ?? null })}
    )
    on conflict (instance_id) do update set
      release_version=excluded.release_version,
      instance_role='scheduler',
      hostname=excluded.hostname,
      last_seen_at=now(),
      metadata=excluded.metadata
  `;
}
