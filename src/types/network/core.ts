import type { ProviderRuntimeMetadata } from "@/types/provider";
import type { EntityScope } from "@/types/tenancy";

export type NetworkServiceStatus = "operational" | "degraded" | "unavailable";
export type NetworkRiskLevel = "critical" | "high" | "medium" | "low";
export type NetworkDecisionCategory = "critical" | "approval" | "recommended" | "resolved";
export type NetworkInvestigationStatus =
  | "new"
  | "investigating"
  | "awaiting_approval"
  | "contained"
  | "monitoring"
  | "resolved"
  | "false_positive"
  | "accepted_risk";

export type NetworkSummary = EntityScope & ProviderRuntimeMetadata & {
  healthScore: number;
  previousHealthScore: number;
  activeConnections: number;
  managedAssets: number;
  sensorCoverage: number;
  dnsVisibility: number;
  unmonitoredSegments: number;
  suspiciousConnections: number;
  serviceStatus: NetworkServiceStatus;
  freshnessSeconds: number;
  calculatedAt: string;
  confidence: number;
  dataCompleteness: number;
  lastSuccessfulSync: string;
  timeRangeLabel: string;
  positiveContributors: string[];
  negativeContributors: string[];
  limitations: string[];
  dataSources: string[];
};

export type NetworkRiskReason = {
  code: string;
  label: string;
  description: string;
  confidence: number;
};

export type NetworkConnection = EntityScope & {
  id: string;
  occurredAt: string;
  sourceDeviceId?: string;
  sourceDeviceLabel?: string;
  sourceUserId?: string;
  sourceUserLabel?: string;
  sourceIp?: string;
  processName?: string;
  destinationIp: string;
  destinationDomain?: string;
  destinationCategory?: string;
  sourcePort?: number;
  destinationPort: number;
  protocol: string;
  bytesSent: number;
  bytesReceived: number;
  firstSeen: string;
  lastSeen: string;
  frequency: number;
  riskScore: number;
  riskLevel: NetworkRiskLevel;
  reasons: NetworkRiskReason[];
  sensorId: string;
  sensorLabel: string;
  departmentId?: string;
  departmentLabel?: string;
  businessServiceId?: string;
  businessServiceLabel?: string;
  ownerId?: string;
  ownerLabel?: string;
  investigationStatus: "observed" | "under_review" | "confirmed" | "resolved" | "false_positive";
  evidenceAvailable: boolean;
  appliedPolicies: string[];
  relatedIncidentIds: string[];
  destinationNormalForEntity: boolean;
  similarActivityCount: number;
};

export type NetworkDecision = EntityScope & {
  id: string;
  title: string;
  description: string;
  category: NetworkDecisionCategory;
  riskLevel: NetworkRiskLevel;
  businessImpact: NetworkRiskLevel;
  detectedAt: string;
  currentState: string;
  requiredDecision: string;
  owner?: string;
  confidence: number;
  sourceDevice: string;
  user: string;
  process: string;
  destination: string;
  department: string;
  businessService: string;
  connectionId: string;
  evidenceAvailable: boolean;
  recommendedAction: string;
  expectedRiskReduction: number;
  possibleSideEffects: string[];
  requiresApproval: boolean;
  rollbackAvailable: boolean;
  estimatedScope: string;
};

export type NetworkIntelligenceItem = EntityScope & {
  id: string;
  title: string;
  description: string;
  impact: number;
  source: "network" | "sensor" | "dns" | "policy" | "agent";
  createdAt: string;
};
