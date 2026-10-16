import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { softwareInventorySnapshotSchema } from "@/schemas/agent-exposure.schema";
import { ingestSoftwareInventory } from "@/services/agent-exposure.service";
import type { SoftwareInventorySnapshot } from "@/types/agent-control-plane";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`software-inventory:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 4 });
  if (!guard.ok) return apiError("Software inventory frequency exceeded the configured guard.", 429, undefined, "RATE_LIMITED", { scope: auth.identity, correlationId, headers: { "retry-after": String(guard.retryAfterSeconds) } });
  const parsed = await parseJsonBody<SoftwareInventorySnapshot>(request, softwareInventorySnapshotSchema, { maximumBytes: 2_000_000 });
  if (!parsed.ok) return apiError(parsed.message, 422, parsed.issues, "VALIDATION_FAILED", { scope: auth.identity, correlationId });
  try {
    return apiOk(await ingestSoftwareInventory(auth.identity, parsed.data, correlationId), { scope: auth.identity, correlationId, source: "backend-core" });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
