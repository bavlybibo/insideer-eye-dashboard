"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { Tenant } from "@/types/tenancy";

const TenantContext = createContext<Tenant | null>(null);

export function TenantProvider({ tenant, children }: { tenant: Tenant; children: ReactNode }) {
  return <TenantContext.Provider value={tenant}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const value = useContext(TenantContext);
  if (!value) throw new Error("useTenant must be used within TenantProvider.");
  return value;
}
