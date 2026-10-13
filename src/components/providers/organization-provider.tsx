"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { Organization } from "@/types/tenancy";

const OrganizationContext = createContext<Organization | null>(null);

export function OrganizationProvider({ organization, children }: { organization: Organization; children: ReactNode }) {
  return <OrganizationContext.Provider value={organization}>{children}</OrganizationContext.Provider>;
}

export function useOrganization() {
  const value = useContext(OrganizationContext);
  if (!value) throw new Error("useOrganization must be used within OrganizationProvider.");
  return value;
}
