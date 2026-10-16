"use client";

import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { ApiEnvelope } from "@/types/api";

export type ExplicitIdentityLinkInput = {
  endpointUserKey: string;
  deviceId: string;
  iamUserId: string;
};

export type ExplicitIdentityLinkResult = {
  endpointUserKey: string;
  deviceId: string;
  agentId?: string;
  iamUserId?: string;
  state: "linked" | "unlinked" | "review";
  matchMethod: "explicit" | "exact_username" | "unmatched";
  confidence: number;
};

export async function createExplicitIdentityLink(input: ExplicitIdentityLinkInput) {
  const response = await apiRequest<ApiEnvelope<ExplicitIdentityLinkResult>>(
    API_CONTRACTS.users.identityLinks,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  return response.data;
}
