"use client";

import { createContext, useContext, type ReactNode } from "react";

import { BrowserStorageScopeProvider } from "@/components/providers/browser-storage-scope-provider";
import { EnvironmentProvider, useEnvironment } from "@/components/providers/environment-provider";
import { OrganizationProvider, useOrganization } from "@/components/providers/organization-provider";
import { TenantProvider, useTenant } from "@/components/providers/tenant-provider";
import type {
  ControlPlaneContext,
  Environment,
  Organization,
  Tenant,
} from "@/types/tenancy";

type ControlPlaneContextValue = ControlPlaneContext & {
  environments: Environment[];
  setEnvironment: (environmentId: string) => void;
};

const Context = createContext<ControlPlaneContextValue | null>(null);

function ControlPlaneContextBridge({ children, userId }: { children: ReactNode; userId: string }) {
  const tenant = useTenant();
  const organization = useOrganization();
  const { environment, environments, setEnvironment } = useEnvironment();
  return (
    <Context.Provider value={{ tenant, organization, environment, environments, setEnvironment }}>
      <BrowserStorageScopeProvider
        scope={{
          tenantId: tenant.id,
          organizationId: organization.id,
          environmentId: environment.id,
          userId,
        }}
      >
        {children}
      </BrowserStorageScopeProvider>
    </Context.Provider>
  );
}

export function ControlPlaneContextProvider({
  children,
  tenant,
  organization,
  environments,
  initialEnvironmentId,
  userId,
}: {
  children: ReactNode;
  tenant: Tenant;
  organization: Organization;
  environments: Environment[];
  initialEnvironmentId: string;
  userId: string;
}) {
  return (
    <TenantProvider tenant={tenant}>
      <OrganizationProvider organization={organization}>
        <EnvironmentProvider environments={environments} initialEnvironmentId={initialEnvironmentId}>
          <ControlPlaneContextBridge userId={userId}>{children}</ControlPlaneContextBridge>
        </EnvironmentProvider>
      </OrganizationProvider>
    </TenantProvider>
  );
}

export function useControlPlaneContext() {
  const value = useContext(Context);
  if (!value) {
    throw new Error("useControlPlaneContext must be used within ControlPlaneContextProvider.");
  }
  return value;
}
