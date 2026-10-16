import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLiveAudit } from "@/services/operational-views.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("audit.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const data = await getLiveAudit(auth.scope);
  const page = query.data.page ?? 1;
  const pageSize = query.data.pageSize ?? 50;
  const search = query.data.search?.toLowerCase();
  const filtered = search
    ? data.events.filter((event) => JSON.stringify(event).toLowerCase().includes(search))
    : data.events;
  const events = filtered.slice((page - 1) * pageSize, page * pageSize);
  return apiOk({ ...data, events }, {
    source: "backend-core",
    scope: auth.scope,
    correlationId: getCorrelationId(request),
    pagination: { page, pageSize, total: filtered.length },
  });
}
