"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useScopedStorageKey } from "@/components/providers/browser-storage-scope-provider";
import { readScopedJson, safeStorageSet } from "@/lib/browser-storage";

type Primitive = string | number | boolean;
type WorkspaceState = Record<string, Primitive>;

function parseValue(raw: string, template: Primitive): Primitive {
  if (typeof template === "number") {
    const value = Number(raw);
    return Number.isFinite(value) ? value : template;
  }
  if (typeof template === "boolean") return raw === "true";
  return raw;
}

function readQueryState<T extends WorkspaceState>(defaults: T): Partial<T> {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const next: Partial<T> = {};
  const mutable = next as Record<string, Primitive>;

  for (const key of Object.keys(defaults) as Array<keyof T>) {
    const raw = params.get(String(key));
    if (raw !== null) mutable[String(key)] = parseValue(raw, defaults[key]);
  }

  return next;
}

function sanitizeStoredState<T extends WorkspaceState>(raw: Record<string, unknown> | null, defaults: T): Partial<T> {
  if (!raw) return {};
  const next: Partial<T> = {};
  const mutable = next as Record<string, Primitive>;

  for (const key of Object.keys(defaults) as Array<keyof T>) {
    const value = raw[String(key)];
    if (typeof value === typeof defaults[key]) mutable[String(key)] = value as Primitive;
  }

  return next;
}

export function useWorkspaceViewState<T extends WorkspaceState>({
  storageKey,
  defaults,
}: {
  storageKey: string;
  defaults: T;
}) {
  const defaultsSignature = JSON.stringify(defaults);
  const defaultsRef = useRef({ signature: defaultsSignature, value: defaults });
  if (defaultsRef.current.signature !== defaultsSignature) {
    defaultsRef.current = { signature: defaultsSignature, value: defaults };
  }
  const stableDefaults = defaultsRef.current.value;
  const scopedStorageKey = useScopedStorageKey(storageKey);
  const [state, setState] = useState<T>(stableDefaults);
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const storedRaw = readScopedJson<Record<string, unknown>>({
        storage: window.localStorage,
        scopedKey: scopedStorageKey,
        legacyKeys: [storageKey],
      });
      const stored = sanitizeStoredState(storedRaw, stableDefaults);
      const query = readQueryState(stableDefaults);
      setState({ ...stableDefaults, ...stored, ...query });
      setHydratedStorageKey(scopedStorageKey);
    });
    return () => {
      cancelled = true;
    };
  }, [scopedStorageKey, stableDefaults, storageKey]);

  useEffect(() => {
    if (hydratedStorageKey !== scopedStorageKey) return;

    safeStorageSet(window.localStorage, scopedStorageKey, JSON.stringify(state));

    const url = new URL(window.location.href);
    for (const key of Object.keys(stableDefaults) as Array<keyof T>) {
      const value = state[key];
      if (value === stableDefaults[key] || value === "" || value === false) {
        url.searchParams.delete(String(key));
      } else {
        url.searchParams.set(String(key), String(value));
      }
    }

    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [hydratedStorageKey, scopedStorageKey, stableDefaults, state]);

  const setField = useCallback(<Key extends keyof T>(key: Key, value: T[Key]) => {
    setState((current) => ({ ...current, [key]: value }));
  }, []);

  const patchState = useCallback((patch: Partial<T>) => {
    setState((current) => ({ ...current, ...patch }));
  }, []);

  const resetState = useCallback(() => setState(stableDefaults), [stableDefaults]);

  return {
    state,
    setState,
    setField,
    patchState,
    resetState,
    hydrated: hydratedStorageKey === scopedStorageKey,
  };
}
