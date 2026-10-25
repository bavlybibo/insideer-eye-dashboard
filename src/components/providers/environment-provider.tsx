"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { safeStorageSet } from "@/lib/browser-storage";
import type { Environment } from "@/types/tenancy";

type EnvironmentContextValue = {
  environment: Environment;
  environments: Environment[];
  setEnvironment: (environmentId: string) => void;
};

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null);

export function EnvironmentProvider({
  environments,
  initialEnvironmentId,
  children,
}: {
  environments: Environment[];
  initialEnvironmentId: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedSlug = searchParams.get("environment");
  const initialEnvironment =
    environments.find((item) => item.slug === requestedSlug) ??
    environments.find((item) => item.id === initialEnvironmentId) ??
    environments[0];

  if (!initialEnvironment) {
    throw new Error("EnvironmentProvider requires at least one environment.");
  }

  const [selectedEnvironmentId, setSelectedEnvironmentId] = useState(initialEnvironment.id);
  const environment = useMemo(
    () =>
      environments.find((item) => item.slug === requestedSlug) ??
      environments.find((item) => item.id === selectedEnvironmentId) ??
      initialEnvironment,
    [environments, initialEnvironment, requestedSlug, selectedEnvironmentId],
  );

  useEffect(() => {
    safeStorageSet(window.sessionStorage, "insideer-eye.environment-id", environment.id);
  }, [environment.id]);

  const setEnvironment = useCallback(
    (environmentId: string) => {
      const nextEnvironment = environments.find((item) => item.id === environmentId);
      if (!nextEnvironment || nextEnvironment.id === environment.id) return;
      setSelectedEnvironmentId(nextEnvironment.id);

      const params = new URLSearchParams(searchParams.toString());
      params.set("environment", nextEnvironment.slug);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      router.refresh();
    },
    [environment.id, environments, pathname, router, searchParams],
  );

  const value = useMemo(
    () => ({ environment, environments, setEnvironment }),
    [environment, environments, setEnvironment],
  );

  return <EnvironmentContext.Provider value={value}>{children}</EnvironmentContext.Provider>;
}

export function useEnvironment() {
  const value = useContext(EnvironmentContext);
  if (!value) throw new Error("useEnvironment must be used within EnvironmentProvider.");
  return value;
}
