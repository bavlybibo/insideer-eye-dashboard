import { apiError, apiOk } from "@/lib/api/response";
import { runDueDetectionRules } from "@/services/soc/detection-rule-runner.service";
import {
  authenticateScheduledHuntRunner,
  runDueHuntingSchedules,
} from "@/services/soc/scheduled-hunt.service";

export async function POST(request: Request) {
  if (!authenticateScheduledHuntRunner(request)) {
    return apiError(
      "SOC scheduler authentication failed.",
      401,
      undefined,
      "AUTH_REQUIRED",
    );
  }
  const [hunts, detections] = await Promise.all([
    runDueHuntingSchedules(50),
    runDueDetectionRules(20),
  ]);
  return apiOk(
    {
      observedAt: new Date().toISOString(),
      huntSchedules: hunts,
      detectionRules: detections,
      executed: hunts.due + detections.due,
    },
    { source: "backend-core" },
  );
}
