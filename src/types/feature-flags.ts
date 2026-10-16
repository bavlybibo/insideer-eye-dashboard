import type { UserRole } from "@/types/user";

export type FeatureFlagName =
  | "policyEngineConnected"
  | "networkModuleEnabled"
  | "networkDigitalTwinEnabled"
  | "dnsIntelligenceEnabled"
  | "networkInvestigationsEnabled"
  | "complianceEnabled"
  | "integrationsEnabled"
  | "employeePortalEnabled"
  | "experimentalRiskModelEnabled";

export type FeatureFlag = {
  name: FeatureFlagName;
  enabled: boolean;
  tenantIds?: string[];
  environmentIds?: string[];
  roles?: UserRole[];
  rolloutPercentage?: number;
  betaTenantIds?: string[];
};
