import type {
  EntityReference,
  ProviderReference,
  TelemetryState,
} from "@/types/decision-control-plane/core";
import type { Decision } from "@/types/decision-control-plane/decision";

export type DecisionCategory = "critical" | "approval" | "recommended" | "resolved";

export type DecisionItem = Decision & {
  asset: string;
  category: DecisionCategory;
  impactLabel: string;
  occurredAt: string;
  recommendedAction: string;
  evidencePoints: string[];
  affectedEntities: string[];
  department?: string;
  businessService?: string;
  status?: string;
  requiredDecision?: string;
  expectedRiskReduction?: number;
  possibleSideEffects?: string[];
  requiresApproval?: boolean;
  rollbackAvailable?: boolean;
};

export type OperationalDebtItem = {
  id: string;
  label: string;
  count: number;
  riskPoints: number;
  trend: "up" | "down" | "stable";
  oldestAge: string;
  owner: string;
  href: string;
};

export type ProviderHealth = {
  id: string;
  label: string;
  state: TelemetryState;
  updatedAt: string;
  coverage: number;
  confidence: number;
  detail: string;
};

export type DecisionLedgerData = {
  decisions: DecisionItem[];
  providerHealth: ProviderHealth[];
  updatedAt: string;
  environmentLabel: string;
};
