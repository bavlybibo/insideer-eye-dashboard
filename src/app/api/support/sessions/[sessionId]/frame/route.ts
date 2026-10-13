import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { getRemoteSupportLiveFrame } from "@/services/attended-support-provider.service";

export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const auth = await authorizeApi("support.remote.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const correlationId = getCorrelationId(request);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId });
  const frame = await getRemoteSupportLiveFrame(auth.scope, route.data.sessionId);
  if (!frame) return apiError("No live attended-support frame is available.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId });
  return new Response(new Uint8Array(frame.image_bytes), { status: 200, headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-frame-sha256": frame.sha256, "x-frame-captured-at": new Date(frame.captured_at).toISOString(), "x-content-type-options": "nosniff" } });
}
