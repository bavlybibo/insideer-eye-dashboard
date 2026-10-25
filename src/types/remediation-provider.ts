export type RemediationProviderCapability = "patch" | "privilege";

export type RemediationProviderIdentity = {
  providerId: string;
  credentialId: string;
  tenantId: string;
  organizationId?: string;
  environmentId?: string;
  capabilities: RemediationProviderCapability[];
};
