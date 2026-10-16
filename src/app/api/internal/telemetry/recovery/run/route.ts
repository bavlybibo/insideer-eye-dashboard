import { apiError, apiOk } from "@/lib/api/response";
import { runTelemetryRecovery } from "@/services/insider-risk/telemetry-recovery.service";
import { authenticatePlatformScheduler } from "@/services/platform/scheduler-auth";

export async function POST(request: Request) {
  if (!authenticatePlatformScheduler(request)) {
    return apiError("Platform scheduler authentication failed.", 401, undefined, "AUTH_REQUIRED");
  }
  const recovery = await runTelemetryRecovery(20);
  return apiOk({ observedAt: new Date().toISOString(), recovery }, { source: "backend-core" });
}
