import type { EntityScope } from "@/types/tenancy";
import type { NetworkInvestigationStatus, NetworkRiskLevel } from "@/types/network/core";

export type NetworkInvestigation = EntityScope & {
  id: string;
  title: string;
  summary: string;
  hypothesis: string;
  status: NetworkInvestigationStatus;
  priority: NetworkRiskLevel;
  businessImpact: NetworkRiskLevel;
  confidence: number;
  owner?: string;
  createdAt: string;
  updatedAt: string;
  connectionIds: string[];
  domainIds: string[];
  deviceIds: string[];
  userIds: string[];
  incidentIds: string[];
  policyIds: string[];
  analystNotes: Array<{ id: string; author: string; body: string; createdAt: string }>;
  timeline: Array<{ id: string; title: string; detail: string; occurredAt: string; source: string }>;
  evidence: Array<{
    id: string;
    type: "network" | "dns" | "agent" | "firewall" | "sensor";
    label: string;
    source: string;
    observedAt: string;
    freshnessSeconds: number;
  }>;
  auditReference: string;
};
