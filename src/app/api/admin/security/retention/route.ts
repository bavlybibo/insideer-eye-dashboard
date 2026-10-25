import { z } from "zod";

import { authorizeApi } from "@/lib/api/auth";
import { parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import {
  legalHoldCreateSchema,
  legalHoldReleaseSchema,
  retentionPolicySchema,
} from "@/schemas/enterprise-security.schema";
import {
  createLegalHold,
  executeRetentionPolicy,
  getRetentionPosture,
  releaseLegalHold,
  upsertRetentionPolicy,
} from "@/services/platform/retention-governance.service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("policy"), policy: retentionPolicySchema }),
  z.object({ action: z.literal("create_hold"), hold: legalHoldCreateSchema }),
  z.object({ action: z.literal("release_hold"), release: legalHoldReleaseSchema }),
  z.object({
    action: z.literal("execute"),
    dataClass: z.enum([
      "telemetry",
      "agent_health",
      "integration_events",
      "hunting_runs",
      "detection_runs",
      "support_messages",
      "visual_evidence",
    ]),
    confirm: z.literal("DELETE_EXPIRED_DATA"),
    reason: z.string().trim().min(20).max(1000),
  }),
]);

export async function GET(request: Request) {
  const auth = await authorizeApi("retention.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await getRetentionPosture(auth.scope), { source: "backend-core", scope: auth.scope });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("retention.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, actionSchema);
  if (!parsed.ok) return apiError("Invalid retention governance request.", 422, parsed.issues, "VALIDATION_FAILED");
  try {
    const data =
      parsed.data.action === "policy"
        ? await upsertRetentionPolicy(auth.scope, parsed.data.policy, auth.user.id)
        : parsed.data.action === "create_hold"
          ? await createLegalHold(auth.scope, parsed.data.hold, auth.user.id)
          : parsed.data.action === "release_hold"
            ? await releaseLegalHold(auth.scope, parsed.data.release.holdId, parsed.data.release.reason, auth.user.id)
            : await executeRetentionPolicy(auth.scope, parsed.data.dataClass, auth.user.id, parsed.data.reason);
    return apiOk(data, { source: "backend-core", scope: auth.scope });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Retention governance failed.", 409);
  }
}
