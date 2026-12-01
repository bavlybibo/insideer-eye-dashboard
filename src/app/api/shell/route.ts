import { authenticateApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getShellData } from "@/services/shell.service";

export async function GET(request: Request) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk(await getShellData(auth.scope), {
    scope: auth.scope,
    correlationId: getCorrelationId(request),
  });
}
