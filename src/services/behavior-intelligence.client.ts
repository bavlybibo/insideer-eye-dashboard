import { API_CONTRACTS } from "@/config/api-contracts";
import { ApiError, apiRequest } from "@/services/http-client";
import type { ApiEnvelope } from "@/types/api";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";

function verifyEnvironment<T>(response: ApiEnvelope<T>, environmentId: string): T {
  if (!response.data || response.meta?.scope?.environmentId !== environmentId)
    throw new ApiError("The response environment did not match the selected scope.", 502, "SCOPE_MISMATCH");
  return response.data;
}
export async function readBehaviorWorkspace(environmentId: string, signal?: AbortSignal, summaryOnly = false) {
  const response = await apiRequest<ApiEnvelope<BehaviorWorkspaceView>>(API_CONTRACTS.behaviorIntelligence + (summaryOnly ? "?view=summary" : ""), {
    headers: { "x-environment-id": environmentId },
    signal,
  });
  return verifyEnvironment(response, environmentId);
}
export async function mutateBehaviorWorkspace(environmentId: string, body: Record<string, unknown>) {
  const response = await apiRequest<ApiEnvelope<unknown>>(API_CONTRACTS.behaviorIntelligence, {
    method: "POST",
    headers: { "x-environment-id": environmentId },
    body: JSON.stringify(body),
  });
  return verifyEnvironment(response, environmentId);
}
