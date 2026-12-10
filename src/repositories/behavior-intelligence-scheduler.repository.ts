import "server-only";
import { getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk/client";

// System scheduler sees routing metadata only. Customer content stays behind withRlsScope.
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
