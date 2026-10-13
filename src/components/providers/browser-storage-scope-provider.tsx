"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { buildScopedStorageKey, type BrowserStorageScope } from "@/lib/browser-storage";

const BrowserStorageScopeContext = createContext<BrowserStorageScope | null>(null);

export function BrowserStorageScopeProvider({
  scope,
  children,
}: {
  scope: BrowserStorageScope;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      environmentId: scope.environmentId,
      userId: scope.userId,
    }),
    [scope.environmentId, scope.organizationId, scope.tenantId, scope.userId],
  );

  return (
    <BrowserStorageScopeContext.Provider value={value}>
      {children}
    </BrowserStorageScopeContext.Provider>
  );
}

export function useBrowserStorageScope() {
  return useContext(BrowserStorageScopeContext) ?? {};
}

export function useScopedStorageKey(baseKey: string) {
  const scope = useBrowserStorageScope();
  return useMemo(
    () => buildScopedStorageKey(baseKey, scope),
    [baseKey, scope.environmentId, scope.organizationId, scope.tenantId, scope.userId],
  );
}
