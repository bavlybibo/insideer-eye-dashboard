import { hasPermission } from "@/config/rbac";
import { authorizeApi } from "@/lib/api/auth";
import { repositoryErrorResponse } from "@/lib/api/domain-error";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { analystNoteRepository } from "@/repositories/analyst-note.repository";
import { analystNoteRouteParamsSchema, updateAnalystNoteSchema } from "@/schemas/decision.schema";
import { governedRequestService } from "@/services/governed-request.service";
import type { UpdateAnalystNoteInput } from "@/types/decision-control-plane";

export async function PATCH(request: Request, { params }: { params: Promise<{ decisionId: string; noteId: string }> }) {
  const auth = await authorizeApi("notes.create", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedParams = parseRouteParams<{ decisionId: string; noteId: string }>(await params, analystNoteRouteParamsSchema);
  if (!parsedParams.ok) return apiError(parsedParams.message, 422, parsedParams.issues, "VALIDATION_FAILED");
  const parsed = await parseJsonBody<{ version: number } & UpdateAnalystNoteInput>(request, updateAnalystNoteSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED");
  const { version, ...changes } = parsed.data;
  try {
    const note = await analystNoteRepository.update(
      parsedParams.data.decisionId,
      parsedParams.data.noteId,
      changes,
      version,
      governedRequestService.actorFromUser(auth.user),
      hasPermission(auth.user.role, "notes.manage"),
      auth.scope,
    );
    return apiOk(note, { scope: auth.scope, correlationId: getCorrelationId(request) });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ decisionId: string; noteId: string }> }) {
  const auth = await authorizeApi("notes.create", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedParams = parseRouteParams<{ decisionId: string; noteId: string }>(await params, analystNoteRouteParamsSchema);
  if (!parsedParams.ok) return apiError(parsedParams.message, 422, parsedParams.issues, "VALIDATION_FAILED");
  try {
    await analystNoteRepository.delete(
      parsedParams.data.decisionId,
      parsedParams.data.noteId,
      governedRequestService.actorFromUser(auth.user),
      hasPermission(auth.user.role, "notes.manage"),
      auth.scope,
    );
    return new Response(null, { status: 204 });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}
