import { authorizeApi } from "@/lib/api/auth";
import { apiError, apiOk } from "@/lib/api/response";
import { exportAuditEvidence } from "@/services/platform/audit-export.service";
export async function GET(request: Request) {
  const auth = await authorizeApi("audit.export", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const url = new URL(request.url);
  const fromAt = url.searchParams.get("fromAt") ?? undefined;
  const toAt = url.searchParams.get("toAt") ?? undefined;
  const limit = Math.min(Number(url.searchParams.get("limit") || "10000") || 10000, 10000);
  try {
    return apiOk(await exportAuditEvidence(auth.scope, { fromAt, toAt, limit }, auth.user.id), {
      source: "backend-core",
      scope: auth.scope,
    });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Audit export failed.", 409);
  }
}
