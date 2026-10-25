import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { iamAssignmentPreviewSchema } from "@/schemas/iam-admin.schema";
import { previewIamAssignment } from "@/services/iam/iam-admin.service";

export async function POST(request: Request) {
  const auth = await authorizeApi("access.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsed = await parseJsonBody(request, iamAssignmentPreviewSchema);
  if (!parsed.ok) {
    return apiError("Invalid assignment preview request.", 422, parsed.issues, "VALIDATION_FAILED");
  }
  try {
    return apiOk(await previewIamAssignment(auth.scope, auth.user.id, parsed.data), {
      source: "backend-core",
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Assignment preview failed.", 409);
  }
}
