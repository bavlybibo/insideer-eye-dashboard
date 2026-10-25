import { getCorrelationId, readBinaryBody } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";
import { authenticateAgent } from "@/lib/agents/auth";
import { agentApiError, agentAuthError } from "@/lib/agents/http";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { storeEvidenceSnapshot } from "@/services/agent-0191.service";

function requiredHeader(request: Request, name: string) {
  const value = request.headers.get(name)?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}
function integerHeader(request: Request, name: string, min: number, max: number) {
  const value = Number(requiredHeader(request, name));
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} is outside the allowed range.`);
  return value;
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const auth = await authenticateAgent(request);
  if (!auth.ok) return agentAuthError(auth, correlationId);
  const guard = checkAgentRateLimit(`evidence-snapshot:${auth.identity.agentId}`, { windowMs: 60_000, maximum: 30 });
  if (!guard.ok)
    return apiError("Evidence snapshot upload is temporarily rate limited.", 429, undefined, "RATE_LIMITED", {
      scope: auth.identity,
      correlationId,
    });
  if ((request.headers.get("content-type") ?? "").split(";", 1)[0] !== "image/jpeg")
    return apiError("Evidence snapshots must use image/jpeg.", 415, undefined, "VALIDATION_FAILED", {
      scope: auth.identity,
      correlationId,
    });
  if ((request.headers.get("x-evidence-transport") ?? "").trim() !== "jpeg-evidence-v1")
    return apiError("Evidence transport must be jpeg-evidence-v1.", 422, undefined, "VALIDATION_FAILED", {
      scope: auth.identity,
      correlationId,
    });
  try {
    const body = await readBinaryBody(request, 4 * 1024 * 1024);
    if (!body.ok)
      return apiError(body.message, 413, undefined, "PAYLOAD_TOO_LARGE", { scope: auth.identity, correlationId });
    const bytes = body.data;
    const severity = requiredHeader(request, "x-evidence-trigger-severity").toLowerCase();
    if (severity !== "high" && severity !== "critical") throw new Error("Evidence severity must be high or critical.");
    const result = await storeEvidenceSnapshot({
      identity: auth.identity,
      bytes,
      correlationId,
      metadata: {
        evidenceId: requiredHeader(request, "x-evidence-id"),
        alertId: requiredHeader(request, "x-evidence-alert-id"),
        sourceEventId: request.headers.get("x-evidence-source-event-id")?.trim() || undefined,
        causalityId: request.headers.get("x-evidence-causality-id")?.trim() || undefined,
        ruleId: requiredHeader(request, "x-evidence-rule-id"),
        triggerSeverity: severity,
        riskScore: integerHeader(request, "x-evidence-risk-score", 0, 100),
        capturedAt: requiredHeader(request, "x-evidence-captured-at"),
        offsetSeconds: integerHeader(request, "x-evidence-offset-seconds", 0, 30),
        width: integerHeader(request, "x-evidence-width", 1, 16384),
        height: integerHeader(request, "x-evidence-height", 1, 16384),
        displayCount: integerHeader(request, "x-evidence-display-count", 1, 32),
        sha256: requiredHeader(request, "x-evidence-sha256").toLowerCase(),
        retentionUntil: requiredHeader(request, "x-evidence-retention-until"),
        privacyState: requiredHeader(request, "x-evidence-privacy-state"),
        foregroundProcess: request.headers.get("x-evidence-foreground-process")?.trim() || undefined,
        transport: "jpeg-evidence-v1",
      },
    });
    return apiOk(result, { scope: auth.identity, correlationId, source: "backend-core" });
  } catch (cause) {
    return agentApiError(cause, { scope: auth.identity, correlationId });
  }
}
