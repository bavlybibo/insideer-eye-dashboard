import { authorizeApi } from "@/lib/api/auth";
import { repositoryErrorResponse } from "@/lib/api/domain-error";
import { getCorrelationId, parseJsonBody, parseRouteParams } from "@/lib/api/request";
import { apiAccepted, apiError, apiOk } from "@/lib/api/response";
import { analystNoteRepository } from "@/repositories/analyst-note.repository";
import { createAnalystNoteSchema, decisionRouteParamsSchema } from "@/schemas/decision.schema";
import { governedRequestService } from "@/services/governed-request.service";
import type { CreateAnalystNoteInput } from "@/types/decision-control-plane";

export async function GET(request: Request, { params }: { params: Promise<{ decisionId: string }> }) {
  const auth = await authorizeApi("decisions.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedParams = parseRouteParams<{ decisionId: string }>(await params, decisionRouteParamsSchema);
  if (!parsedParams.ok) return apiError(parsedParams.message, 422, parsedParams.issues, "VALIDATION_FAILED");
  try {
    return apiOk(await analystNoteRepository.list(parsedParams.data.decisionId, auth.scope), {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ decisionId: string }> }) {
  const auth = await authorizeApi("notes.create", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const parsedParams = parseRouteParams<{ decisionId: string }>(await params, decisionRouteParamsSchema);
  if (!parsedParams.ok) return apiError(parsedParams.message, 422, parsedParams.issues, "VALIDATION_FAILED");
  const parsed = await parseJsonBody<CreateAnalystNoteInput>(request, createAnalystNoteSchema);
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED");
  try {
    const note = await analystNoteRepository.create(
      parsedParams.data.decisionId,
      parsed.data,
      governedRequestService.actorFromUser(auth.user),
      auth.scope,
    );
    return apiAccepted("Analyst note recorded in the decision audit boundary.", note, {
      scope: auth.scope,
      correlationId: getCorrelationId(request),
    });
  } catch (error) {
    return repositoryErrorResponse(error, { scope: auth.scope, correlationId: getCorrelationId(request) });
  }
}
