import type { EntityScope } from "@/types/tenancy";

export type AgentManagementMetadata = EntityScope & {
  agentId: string;
  displayName?: string;
  alias?: string;
  assetLabel?: string;
  tags: string[];
  notes?: string;
  businessOwner?: string;
  team?: string;
  siteOverride?: string;
  businessCriticality: "low" | "standard" | "high" | "critical";
  version: number;
  updatedBy: string;
  updateReason: string;
  createdAt: string;
  updatedAt: string;
};

export type AgentManagementMetadataUpdate = Omit<
  AgentManagementMetadata,
  keyof EntityScope | "agentId" | "version" | "updatedBy" | "createdAt" | "updatedAt"
> & {
  expectedVersion: number;
};
