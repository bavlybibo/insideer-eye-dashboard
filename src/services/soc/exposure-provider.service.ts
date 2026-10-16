import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { providerRequest } from "@/services/provider-http";
import type {
  EpssFindingState,
  ExposureAssessmentResponse,
  KevFindingState,
  ProviderSignalState,
  SoftwareExposureFinding,
  SoftwareInventoryItem,
  SoftwareInventorySnapshot,
} from "@/types/agent-control-plane";

const NVD_DEFAULT = "https://services.nvd.nist.gov/rest/json/cves/2.0";
const CISA_DEFAULT = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
const EPSS_DEFAULT = "https://api.first.org/data/v1/epss";
const NVD_CACHE_HOURS = 12;
const SIGNAL_CACHE_HOURS = 24;

type NvdMetric = { cvssData?: { baseScore?: number; baseSeverity?: string } };
type NvdCve = {
  id?: string;
  lastModified?: string;
  metrics?: { cvssMetricV40?: NvdMetric[]; cvssMetricV31?: NvdMetric[]; cvssMetricV30?: NvdMetric[]; cvssMetricV2?: NvdMetric[] };
  references?: Array<{ url?: string; tags?: string[] }>;
  cisaExploitAdd?: string;
};
type NvdResponse = { vulnerabilities?: Array<{ cve?: NvdCve }> };
type KevItem = { cveID?: string; knownRansomwareCampaignUse?: string; dateAdded?: string };
type KevFeed = { vulnerabilities?: KevItem[]; dateReleased?: string };
type EpssItem = { cve?: string; epss?: string; percentile?: string; date?: string; created?: string };
type EpssResponse = { data?: EpssItem[] };
type EpssRecord = { cve: string; probability: number; percentile: number; date?: string };
type CachedCpe = { vulnerabilities: NvdResponse["vulnerabilities"] };
type KevLookup = Map<string, KevItem>;
type SignalResult<T> = { value: T; state: ProviderSignalState };

type CpeMapping = { softwareId?: string; vendor?: string; name?: string; version?: string; cpeName?: string };
type CpeMappingDocument = { mappings?: CpeMapping[] };

function normalized(value: unknown) { return String(value ?? "").trim().toLowerCase(); }

function configuredMappings(): CpeMapping[] {
  const raw = process.env.EXPOSURE_CPE_MAP_JSON?.trim();
  if (!raw) return [];
  if (raw.length > 200_000) throw new Error("EXPOSURE_CPE_MAP_JSON exceeds the 200 KB safety limit.");
  const parsed = JSON.parse(raw) as CpeMappingDocument;
  return Array.isArray(parsed.mappings)
    ? parsed.mappings.filter((entry) => typeof entry?.cpeName === "string" && entry.cpeName.startsWith("cpe:2.3:"))
    : [];
}

function resolveExplicitCpe(item: SoftwareInventoryItem, mappings: CpeMapping[]) {
  if (item.productCodeCpe?.startsWith("cpe:2.3:")) return item.productCodeCpe;
  const mapping = mappings.find((entry) => {
    if (entry.softwareId && entry.softwareId === item.softwareId) return !entry.version || normalized(entry.version) === normalized(item.version);
    return Boolean(entry.vendor && entry.name)
      && normalized(entry.vendor) === normalized(item.vendor)
      && normalized(entry.name) === normalized(item.name)
      && (!entry.version || normalized(entry.version) === normalized(item.version));
  });
  return mapping?.cpeName?.startsWith("cpe:2.3:") ? mapping.cpeName : undefined;
}

export function exposureProviderEnabled() {
  return (process.env.EXPOSURE_PROVIDER_MODE ?? "disabled").toLowerCase() === "nvd_cisa";
}

async function fetchJson(url: string, provider: string, headers: HeadersInit = {}) {
  return providerRequest<unknown>({ provider, url, method: "GET", headers, timeoutMs: 20_000, retries: 2, maximumResponseBytes: 12 * 1024 * 1024 });
}

function kevMap(feed?: KevFeed) {
  return new Map((feed?.vulnerabilities ?? []).flatMap((item) => item.cveID ? [[item.cveID.toUpperCase(), item] as const] : []));
}

async function loadKev(forceRefresh: boolean): Promise<SignalResult<KevLookup>> {
  const sql = getPostgresClient();
  const cached = await sql<{ record: KevFeed; expires_at: string }[]>`
    select record, expires_at from exposure_provider_cache where cache_key='cisa-kev' limit 1
  `;
  const existing = cached[0];
  const fresh = existing && new Date(existing.expires_at).getTime() > Date.now();
  if (!forceRefresh && fresh) return { value: kevMap(existing.record), state: "available" };

  try {
    const feed = await fetchJson(process.env.CISA_KEV_JSON_URL ?? CISA_DEFAULT, "cisa-kev") as KevFeed;
    const now = new Date();
    const expires = new Date(now.getTime() + SIGNAL_CACHE_HOURS * 3600_000);
    await sql`
      insert into exposure_provider_cache (cache_key, provider, fetched_at, expires_at, record)
      values ('cisa-kev', 'cisa-kev', ${now.toISOString()}, ${expires.toISOString()}, ${sql.json(feed)})
      on conflict (cache_key) do update set provider=excluded.provider, fetched_at=excluded.fetched_at,
        expires_at=excluded.expires_at, record=excluded.record
    `;
    return { value: kevMap(feed), state: "available" };
  } catch {
    return existing?.record?.vulnerabilities
      ? { value: kevMap(existing.record), state: "stale" }
      : { value: new Map(), state: "unavailable" };
  }
}

function epssBatches(cveIds: string[]) {
  const batches: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const cve of cveIds) {
    const added = cve.length + (current.length ? 1 : 0);
    if (current.length && length + added > 1850) { batches.push(current); current = []; length = 0; }
    current.push(cve); length += added;
  }
  if (current.length) batches.push(current);
  return batches;
}

function parseEpss(item: EpssItem): EpssRecord | null {
  if (!item.cve) return null;
  const probability = Number(item.epss);
  const percentile = Number(item.percentile);
  if (!Number.isFinite(probability) || !Number.isFinite(percentile)) return null;
  return { cve: item.cve.toUpperCase(), probability: Math.max(0, Math.min(1, probability)), percentile: Math.max(0, Math.min(1, percentile)), date: item.date ?? item.created };
}

async function loadEpss(cveIds: string[], forceRefresh: boolean): Promise<SignalResult<Map<string, EpssRecord>>> {
  const unique = [...new Set(cveIds.map((cve) => cve.toUpperCase()))].slice(0, 500);
  if (!unique.length) return { value: new Map(), state: "available" };
  const sql = getPostgresClient();
  const keys = unique.map((cve) => `epss:${cve}`);
  const cached = await sql<{ cache_key: string; expires_at: string; record: EpssRecord }[]>`
    select cache_key, expires_at, record from exposure_provider_cache where cache_key = any(${keys})
  `;
  const byKey = new Map(cached.map((row) => [row.cache_key, row]));
  const result = new Map<string, EpssRecord>();
  const missing: string[] = [];
  for (const cve of unique) {
    const row = byKey.get(`epss:${cve}`);
    if (!forceRefresh && row && new Date(row.expires_at).getTime() > Date.now()) result.set(cve, row.record);
    else missing.push(cve);
  }
  if (!missing.length) return { value: result, state: "available" };

  let fetchFailures = 0;
  for (const batch of epssBatches(missing)) {
    try {
      const url = new URL(process.env.EPSS_API_URL ?? EPSS_DEFAULT);
      url.searchParams.set("cve", batch.join(","));
      const response = await fetchJson(url.toString(), "first-epss", { accept: "application/json", "user-agent": "INSIDEER-EYE/0.61 exposure-remediation" }) as EpssResponse;
      const now = new Date();
      const expires = new Date(now.getTime() + SIGNAL_CACHE_HOURS * 3600_000);
      for (const raw of response.data ?? []) {
        const item = parseEpss(raw);
        if (!item || !batch.includes(item.cve)) continue;
        result.set(item.cve, item);
        await sql`
          insert into exposure_provider_cache (cache_key, provider, fetched_at, expires_at, record)
          values (${`epss:${item.cve}`}, 'first-epss', ${now.toISOString()}, ${expires.toISOString()}, ${sql.json(item)})
          on conflict (cache_key) do update set provider=excluded.provider, fetched_at=excluded.fetched_at,
            expires_at=excluded.expires_at, record=excluded.record
        `;
      }
    } catch { fetchFailures += 1; }
  }

  let staleUsed = false;
  for (const cve of missing) {
    if (result.has(cve)) continue;
    const stale = byKey.get(`epss:${cve}`)?.record;
    if (stale) { result.set(cve, stale); staleUsed = true; }
  }
  if (fetchFailures === 0) return { value: result, state: result.size === unique.length ? "available" : "partial" };
  if (result.size === 0) return { value: result, state: "unavailable" };
  return { value: result, state: staleUsed ? "stale" : "partial" };
}

async function loadNvdForCpe(cpe: string, forceRefresh: boolean): Promise<NvdResponse["vulnerabilities"]> {
  const sql = getPostgresClient();
  if (!forceRefresh) {
    const cached = await sql<{ record: CachedCpe }[]>`select record from exposure_cpe_cache where cpe_name=${cpe} and expires_at > now() limit 1`;
    if (cached[0]) return cached[0].record.vulnerabilities ?? [];
  }
  const url = new URL(process.env.NVD_API_BASE_URL ?? NVD_DEFAULT);
  url.searchParams.set("cpeName", cpe); url.searchParams.set("resultsPerPage", "2000"); url.searchParams.set("noRejected", "");
  const headers = new Headers({ accept: "application/json", "user-agent": "INSIDEER-EYE/0.61 exposure-provider" });
  if (process.env.NVD_API_KEY) headers.set("apiKey", process.env.NVD_API_KEY);
  const response = await fetchJson(`${url.toString()}&isVulnerable`, "nvd-cve-2.0", headers) as NvdResponse;
  const now = new Date(); const expires = new Date(now.getTime() + NVD_CACHE_HOURS * 3600_000);
  const record: CachedCpe = { vulnerabilities: response.vulnerabilities ?? [] };
  await sql`
    insert into exposure_cpe_cache (cpe_name, provider, fetched_at, expires_at, record)
    values (${cpe}, 'nvd-2.0', ${now.toISOString()}, ${expires.toISOString()}, ${sql.json(record)})
    on conflict (cpe_name) do update set provider=excluded.provider, fetched_at=excluded.fetched_at, expires_at=excluded.expires_at, record=excluded.record
  `;
  return record.vulnerabilities;
}

function cvss(cve: NvdCve) {
  const metric = cve.metrics?.cvssMetricV40?.[0] ?? cve.metrics?.cvssMetricV31?.[0] ?? cve.metrics?.cvssMetricV30?.[0] ?? cve.metrics?.cvssMetricV2?.[0];
  return { score: typeof metric?.cvssData?.baseScore === "number" ? metric.cvssData.baseScore : null, severity: String(metric?.cvssData?.baseSeverity ?? "unknown").toLowerCase() };
}

function kevState(cveId: string, kevItem: KevItem | undefined, nvdExploitDate: string | undefined, signal: ProviderSignalState): KevFindingState {
  if (kevItem || nvdExploitDate) return "confirmed";
  if (signal === "available") return "not_listed";
  if (signal === "stale") return "stale_unknown";
  return "unavailable";
}

function epssState(record: EpssRecord | undefined, signal: ProviderSignalState): EpssFindingState {
  if (record) return signal === "stale" ? "stale" : "available";
  if (signal === "available" || signal === "partial") return "not_scored";
  return "unavailable";
}

function finding(item: SoftwareInventoryItem, cve: NvdCve, kev: SignalResult<KevLookup>, epss?: EpssRecord): SoftwareExposureFinding | null {
  if (!cve.id) return null;
  const cveId = cve.id.toUpperCase();
  const rating = cvss(cve); const kevItem = kev.value.get(cveId);
  const knownExploited = Boolean(kevItem || cve.cisaExploitAdd);
  const exploitAvailable = (cve.references ?? []).some((reference) => (reference.tags ?? []).some((tag) => tag.toLowerCase().includes("exploit")));
  const ransomwareObserved = String(kevItem?.knownRansomwareCampaignUse ?? "").toLowerCase() === "known";
  const scoreReasons: string[] = [];
  let score = rating.score === null ? 20 : Math.round(rating.score * 10);
  if (rating.score !== null) scoreReasons.push(`CVSS ${rating.score.toFixed(1)} severity context`);
  if (knownExploited) { score = Math.max(score, 90); scoreReasons.push("Confirmed exploitation evidence (CISA KEV/NVD)"); }
  if (exploitAvailable) { score = Math.min(100, score + 5); scoreReasons.push("Public exploit reference"); }
  if (ransomwareObserved) { score = Math.max(score, 95); scoreReasons.push("CISA ransomware campaign context"); }
  return {
    cveId, softwareId: item.softwareId, softwareName: item.name, softwareVersion: item.version,
    severity: rating.severity, cvssScore: rating.score, knownExploited,
    kevStatus: kevState(cveId, kevItem, cve.cisaExploitAdd, kev.state), kevDateAdded: kevItem?.dateAdded ?? cve.cisaExploitAdd ?? null,
    exploitAvailable, ransomwareObserved,
    epssProbability: epss?.probability ?? null, epssPercentile: epss?.percentile ?? null, epssScoreDate: epss?.date ?? null,
    fixedVersion: null, exposureScore: Math.max(0, Math.min(100, score)),
    scoreReasons: scoreReasons.length ? scoreReasons : ["NVD exact-CPE applicability match"],
    provider: "nvd-2.0+cisa-kev+first-epss", providerUpdatedAt: cve.lastModified ?? new Date().toISOString(),
  };
}

async function mapWithConcurrency<T, R>(values: T[], concurrency: number, task: (value: T) => Promise<R>) {
  const output = new Array<R>(values.length); let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) { const index = cursor++; output[index] = await task(values[index]!); }
  }));
  return output;
}

export async function assessInventoryWithNvdCisa(snapshot: SoftwareInventorySnapshot, options: { forceRefresh?: boolean } = {}): Promise<ExposureAssessmentResponse> {
  const mappings = configuredMappings();
  const configuredItems = snapshot.items.flatMap((item) => { const cpeName = resolveExplicitCpe(item, mappings); return cpeName ? [{ item, cpeName }] : []; });
  const maximumCpes = Math.max(1, Math.min(Number(process.env.EXPOSURE_MAX_CPE_PER_SNAPSHOT ?? "12"), 40));
  const selected = configuredItems.slice(0, maximumCpes);
  const kev = await loadKev(Boolean(options.forceRefresh));
  const providerRows = await mapWithConcurrency(selected, 3, async ({ item, cpeName }) => ({ item, vulnerabilities: await loadNvdForCpe(cpeName, Boolean(options.forceRefresh)) }));
  const cveIds = providerRows.flatMap((row) => (row.vulnerabilities ?? []).flatMap((entry) => entry.cve?.id ? [entry.cve.id.toUpperCase()] : []));
  const epss = await loadEpss(cveIds, Boolean(options.forceRefresh));
  const findings = providerRows
    .flatMap(({ item, vulnerabilities }) => (vulnerabilities ?? []).map((entry) => finding(item, entry.cve ?? {}, kev, entry.cve?.id ? epss.value.get(entry.cve.id.toUpperCase()) : undefined)))
    .filter((entry): entry is SoftwareExposureFinding => Boolean(entry))
    .map((entry) => ({ ...entry, epssStatus: epssState(entry.epssProbability === null ? undefined : epss.value.get(entry.cveId), epss.state) }))
    .sort((left, right) => right.exposureScore - left.exposureScore || left.cveId.localeCompare(right.cveId));
  return {
    schemaVersion: "software-exposure-v1", assessmentId: `exposure_${crypto.randomUUID()}`, inventorySnapshotId: snapshot.snapshotId,
    provider: "nvd-2.0+cisa-kev+first-epss", assessedAt: new Date().toISOString(), findings,
    matchedSoftwareCount: providerRows.filter((row) => (row.vulnerabilities ?? []).length > 0).length,
    unsupportedSoftwareCount: snapshot.items.length - selected.length,
    endOfSupportSoftwareCount: snapshot.items.filter((item) => item.endOfSupportStatus && item.endOfSupportStatus !== "supported").length,
    signalHealth: { nvd: "available", cisaKev: kev.state, epss: epss.state },
  };
}
