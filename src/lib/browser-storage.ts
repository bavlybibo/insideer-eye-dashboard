export type BrowserStorageScope = {
  tenantId?: string;
  organizationId?: string;
  environmentId?: string;
  userId?: string;
};

function normalizePart(value: string | undefined, fallback: string) {
  const normalized = value?.trim();
  return normalized ? encodeURIComponent(normalized) : fallback;
}

function normalizeBaseKey(baseKey: string) {
  return baseKey
    .trim()
    .replace(/^insideer-eye(?:[.:_-]+)?/i, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9:._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-:._]+|[-:._]+$/g, "") || "preference";
}

export function buildScopedStorageKey(baseKey: string, scope: BrowserStorageScope) {
  return [
    "insideer-eye",
    "v2",
    `tenant=${normalizePart(scope.tenantId, "unknown")}`,
    `organization=${normalizePart(scope.organizationId, "unknown")}`,
    `environment=${normalizePart(scope.environmentId, "global")}`,
    `user=${normalizePart(scope.userId, "anonymous")}`,
    normalizeBaseKey(baseKey),
  ].join(":");
}

export function safeStorageGet(storage: Storage | undefined, key: string) {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(storage: Storage | undefined, key: string, value: string) {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeStorageRemove(storage: Storage | undefined, key: string) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function readScopedJson<T>({
  storage,
  scopedKey,
  legacyKeys = [],
}: {
  storage: Storage | undefined;
  scopedKey: string;
  legacyKeys?: string[];
}): T | null {
  const scoped = safeJsonParse<T>(safeStorageGet(storage, scopedKey));
  if (scoped !== null) return scoped;

  for (const legacyKey of legacyKeys) {
    const migrated = safeJsonParse<T>(safeStorageGet(storage, legacyKey));
    if (migrated === null) continue;
    safeStorageSet(storage, scopedKey, JSON.stringify(migrated));
    safeStorageRemove(storage, legacyKey);
    return migrated;
  }

  return null;
}

export function migrateLegacyStorageValue({
  storage,
  scopedKey,
  legacyKey,
}: {
  storage: Storage | undefined;
  scopedKey: string;
  legacyKey: string;
}) {
  if (safeStorageGet(storage, scopedKey) !== null) return false;
  const legacyValue = safeStorageGet(storage, legacyKey);
  if (legacyValue === null) return false;
  const migrated = safeStorageSet(storage, scopedKey, legacyValue);
  if (migrated) safeStorageRemove(storage, legacyKey);
  return migrated;
}

export function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;

  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`);
  return `{${entries.join(",")}}`;
}

export function createClientGeneratedId(prefix: string) {
  const randomId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${randomId}`;
}
