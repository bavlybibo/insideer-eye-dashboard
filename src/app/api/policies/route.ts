import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId, parseListQuery } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { getLivePolicies } from "@/services/operational-views.service";

export async function GET(request: Request) {
  const auth = await authorizeApi("policies.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  const query = parseListQuery(request);
  if (!query.ok) return apiError(query.message, 422, query.issues, "VALIDATION_FAILED", { scope: auth.scope, correlationId: getCorrelationId(request) });
  const data = await getLivePolicies(auth.scope);
  const page = query.data.page ?? 1;
  const pageSize = query.data.pageSize ?? 25;
  const search = query.data.search?.toLowerCase();
  const filtered = search
    ? data.policies.filter((policy) => `${policy.id} ${policy.version} ${policy.key}`.toLowerCase().includes(search))
    : data.policies;
  return apiOk({ ...data, policies: filtered.slice((page - 1) * pageSize, page * pageSize) }, {
    source: "backend-core",
    scope: auth.scope,
    correlationId: getCorrelationId(request),
    pagination: { page, pageSize, total: filtered.length },
  });
}

export async function POST(request: Request) {
  const auth = await authorizeApi("policies.manage", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiError(
    "Policy authoring is not available in the current Agent contract. Existing Agent policy assignment and acknowledgement remain live and read-only.",
    409,
    { supported: ["view_assignment", "view_version", "view_acknowledgement"], requires: "Agent policy authoring and rollout provider" },
    "PROVIDER_UNAVAILABLE",
    { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) },
  );
}
