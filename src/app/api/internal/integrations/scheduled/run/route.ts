import { apiError, apiOk } from "@/lib/api/response";
import { runDueIntegrationConnectors } from "@/services/data-fabric";
import { authenticatePlatformScheduler } from "@/services/platform/scheduler-auth";

export async function POST(request: Request) {
  if (!authenticatePlatformScheduler(request)) return apiError("Platform scheduler authentication failed.", 401, undefined, "AUTH_REQUIRED");
  const result = await runDueIntegrationConnectors(20);
  return apiOk({ observedAt: new Date().toISOString(), integrations: result }, { source: "backend-core" });
}
