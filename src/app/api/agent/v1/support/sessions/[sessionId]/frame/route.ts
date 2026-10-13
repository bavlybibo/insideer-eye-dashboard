import { getCorrelationId, parseRouteParams, readBinaryBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { remoteSupportSessionRouteParamsSchema } from "@/schemas/support.schema";
import { storeRemoteSupportFrame } from "@/services/attended-support-provider.service";

function intHeader(request: Request, name: string, min: number, max: number) {
  const value = Number(request.headers.get(name));
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} is invalid.`);
  return value;
}

export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const route = parseRouteParams(await params, remoteSupportSessionRouteParamsSchema);
  if (!route.ok)
    return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  if ((request.headers.get("content-type") ?? "").split(";", 1)[0] !== "image/jpeg")
    return apiError("Remote-support frames must use image/jpeg.", 415, undefined, "VALIDATION_FAILED", {
      scope: auth.identity,
      correlationId,
    });
  if ((request.headers.get("x-remote-session-id") ?? "").trim() !== route.data.sessionId)
    return apiError("Remote-support frame session header does not match the route.", 409, undefined, "SCOPE_MISMATCH", {
      scope: auth.identity,
      correlationId,
    });
  if ((request.headers.get("x-remote-transport") ?? "").trim() !== "jpeg-frame-v1")
    return apiError("Remote-support transport must be jpeg-frame-v1.", 422, undefined, "VALIDATION_FAILED", {
      scope: auth.identity,
      correlationId,
    });
  try {
    const body = await readBinaryBody(request, 4 * 1024 * 1024);
    if (!body.ok)
      return apiError(body.message, 413, undefined, "PAYLOAD_TOO_LARGE", { scope: auth.identity, correlationId });
    const result = await storeRemoteSupportFrame({
      identity: auth.identity,
      sessionId: route.data.sessionId,
      bytes: body.data,
      capturedAt: request.headers.get("x-frame-captured-at") ?? new Date().toISOString(),
      width: intHeader(request, "x-frame-width", 1, 16384),
      height: intHeader(request, "x-frame-height", 1, 16384),
      displayCount: intHeader(request, "x-display-count", 1, 32),
      correlationId,
    });
    return apiOk(result, { scope: auth.identity, correlationId, source: "backend-core" });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
