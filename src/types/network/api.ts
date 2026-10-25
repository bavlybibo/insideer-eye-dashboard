import type { NetworkInvestigationStatus, NetworkRiskLevel } from "@/types/network/core";

export type NetworkExportRequest = {
  format: "csv" | "json";
  search?: string;
  filters?: Record<string, string>;
  reason: string;
  requestedAt: string;
};

export type NetworkSensorActionInput = {
  action: "test_connection" | "reconnect" | "disable";
  reason: string;
  requestedAt: string;
};

export type NetworkActionRequest = {
  action: "request_block" | "request_isolation" | "accept_risk" | "request_allowlist";
  connectionId?: string;
  domainId?: string;
  deviceId?: string;
  reason: string;
  ticketId?: string;
  approvalPolicyId?: string;
  idempotencyKey: string;
  requestedAt: string;
};

export type CreateNetworkInvestigationInput = {
  title: string;
  summary: string;
  connectionIds: string[];
  ownerId?: string;
  priority: NetworkRiskLevel;
};

export type UpdateNetworkInvestigationInput = {
  status?: NetworkInvestigationStatus;
  priority?: NetworkRiskLevel;
  owner?: string | null;
  analystNote?: string;
  reason: string;
};
