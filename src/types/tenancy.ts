export type Tenant = {
  id: string;
  slug: string;
  name: string;
  status: "active" | "suspended" | "provisioning";
  dataRegion: string;
};

export type Organization = {
  id: string;
  tenantId: string;
  name: string;
  legalName?: string;
  industry?: string;
};

export type EnvironmentKind = "production" | "staging" | "development" | "lab" | "unknown";

export type Environment = {
  id: string;
  tenantId: string;
  organizationId: string;
  slug: string;
  name: string;
  kind: EnvironmentKind;
  status: "active" | "maintenance" | "disabled";
};

export type Workspace = {
  id: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  name: string;
  purpose: string;
};

export type Site = {
  id: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  name: string;
  countryCode: string;
  timeZone: string;
};

export type Department = {
  id: string;
  tenantId: string;
  organizationId: string;
  name: string;
  ownerUserId?: string;
};

export type BusinessService = {
  id: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  name: string;
  criticality: "critical" | "high" | "medium" | "low";
  ownerUserId?: string;
};

export type EntityScope = {
  tenantId: string;
  organizationId: string;
  environmentId: string;
  workspaceId?: string;
  siteId?: string;
};

export type ScopedEntity<T> = T & EntityScope;

export type ControlPlaneContext = {
  tenant: Tenant;
  organization: Organization;
  environment: Environment;
  workspace?: Workspace;
};
