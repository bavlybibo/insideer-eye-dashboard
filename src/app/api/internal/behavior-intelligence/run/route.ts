import { apiError, apiOk } from "@/lib/api/response";
import { dueBehaviorJobs } from "@/repositories/behavior-intelligence-scheduler.repository";
import { executeBehaviorJob, prepareScheduledBehaviorDays } from "@/services/behavior-intelligence.service";
import { authenticatePlatformScheduler } from "@/services/platform/scheduler-auth";
export async function POST(request: Request) {
  if (!authenticatePlatformScheduler(request))
    return apiError("Platform scheduler authentication failed.", 401, undefined, "AUTH_REQUIRED");
  if (process.env.BEHAVIOR_INFERENCE_ENABLED !== "1" && process.env.BEHAVIOR_AUTO_PREPARE_ENABLED !== "1")
    return apiError("Behavior inference is not enabled.", 409, undefined, "STATE_CONFLICT");
  // Drain already-queued work independently of discovery. A bad source day
  // must not prevent an unrelated authorized job from completing.
  const [execution, preparation] = await Promise.allSettled([
    drainScheduledAnalysis(),
    prepareScheduledBehaviorDays(),
  ]);
  if (execution.status === "rejected" || preparation.status === "rejected")
    return apiError("Behavior scheduler could not complete every task.", 503, undefined, "EXTERNAL_SERVICE_UNAVAILABLE");
  return apiOk({ observedAt: new Date().toISOString(), outcomes: execution.value, preparation: preparation.value }, { source: "backend-core" });
}

async function drainScheduledAnalysis() {
  const outcomes = [];
  for (const job of process.env.BEHAVIOR_INFERENCE_ENABLED === "1" ? await dueBehaviorJobs() : [])
    outcomes.push(await executeBehaviorJob(job.scope, job.id));
  return outcomes;
}
