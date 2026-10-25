import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { supportReceiptSchema } from "@/schemas/support.schema";
import { applyEmployeeSupportReceipt } from "@/services/support.service";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`support-receipt:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 180 });
  if (!guard.ok) return apiError("Support receipt updates are temporarily rate limited.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId });
  const parsed = await parseJsonBody(request, supportReceiptSchema, { maximumBytes: 8 * 1024 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try { return apiOk(await applyEmployeeSupportReceipt(auth.identity, parsed.data, correlationId), { scope: auth.identity, correlationId, source: "backend-core" }); }
  catch (cause) { return agentApiError(cause, { scope: auth.identity, correlationId }); }
}
