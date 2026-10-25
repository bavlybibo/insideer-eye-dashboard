import type { ControlPlaneContext, EntityScope, Environment } from "@/types/tenancy";

export const CONTROL_PLANE_ENVIRONMENTS: readonly Environment[] = [
  {
    id: "env_production",
    tenantId: "tenant_insideer_demo",
    organizationId: "org_finco_demo",
    slug: "production",
    name: "Production",
    kind: "production",
    status: "active",
  },
  {
    id: "env_staging",
    tenantId: "tenant_insideer_demo",
    organizationId: "org_finco_demo",
    slug: "staging",
    name: "Staging",
    kind: "staging",
    status: "active",
  },
  {
    id: "env_research_lab",
    tenantId: "tenant_insideer_demo",
    organizationId: "org_finco_demo",
    slug: "research-lab",
    name: "Research Lab",
    kind: "lab",
    status: "active",
  },
] as const;

export const DEFAULT_CONTROL_PLANE_CONTEXT: ControlPlaneContext = {
  tenant: {
    id: "tenant_insideer_demo",
    slug: "insideer-eye",
    name: "Insideer Eye Tenant",
    status: "active",
    dataRegion: "eu-south",
  },
  organization: {
    id: "org_finco_demo",
    tenantId: "tenant_insideer_demo",
    name: "Finco Group",
    legalName: "Finco Group",
    industry: "Financial Services",
  },
  environment: CONTROL_PLANE_ENVIRONMENTS[0],
};

export const DEFAULT_ENTITY_SCOPE: EntityScope = {
  tenantId: DEFAULT_CONTROL_PLANE_CONTEXT.tenant.id,
  organizationId: DEFAULT_CONTROL_PLANE_CONTEXT.organization.id,
  environmentId: DEFAULT_CONTROL_PLANE_CONTEXT.environment.id,
};
