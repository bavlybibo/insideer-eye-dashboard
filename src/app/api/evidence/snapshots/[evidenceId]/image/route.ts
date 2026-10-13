import { z } from "zod";
import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseRouteParams } from "@/lib/api/request";
import { apiError } from "@/lib/api/response";
import { getEvidenceSnapshotImage } from "@/services/agent-0191.service";

const paramsSchema = z.object({ evidenceId: z.string().min(6).max(200) }).strict();
export async function GET(request: Request, { params }: { params: Promise<{ evidenceId: string }> }) {
  const auth = await authorizeApi("agents.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const route = parseRouteParams(await params, paramsSchema);
  if (!route.ok) return apiError(route.message, 422, route.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const image = await getEvidenceSnapshotImage(auth.scope, route.data.evidenceId);
  if (!image) return apiError("Evidence snapshot was not found.", 404, undefined, "RESOURCE_NOT_FOUND", { scope: auth.scope, correlationId: getCorrelationId(request) });
  return new Response(new Uint8Array(image.image_bytes), { status: 200, headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-evidence-sha256": image.sha256, "x-content-type-options": "nosniff" } });
}
