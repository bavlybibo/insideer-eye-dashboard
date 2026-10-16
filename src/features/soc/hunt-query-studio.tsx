"use client";

import { useMemo, useState } from "react";
import { Plus, Play, Save, ShieldPlus, Trash2 } from "lucide-react";

import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { Button } from "@/components/ui/button";
import { API_CONTRACTS } from "@/config/api-contracts";
import { HuntResultWorkspace, type HuntResult } from "@/features/soc/hunt-result-workspace";
import { apiRequest } from "@/services/http-client";
import type { getHuntingSchema } from "@/services/agent-hunting.service";
import type { HuntingQueryInput } from "@/types/agent-control-plane";
import type { DetectionRule } from "@/types/detection-engineering";

type HuntingSchema = ReturnType<typeof getHuntingSchema>;
type FilterDraft = {
  id: string;
  field: string;
  operator: "eq" | "neq" | "contains" | "in" | "gte" | "lte";
  value: string;
};
type SavedHuntLite = {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  visibility: "private" | "team";
  query: HuntingQueryInput;
  updatedAt: string;
};

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

function readData<T>(payload: unknown): T {
  return (payload as { data: T }).data;
}

function readMutationResource<T>(payload: unknown): T {
  return (payload as { data: { resource: T } }).data.resource;
}

function parseFilterValue(filter: FilterDraft) {
  if (filter.operator === "in") {
    return filter.value
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => (/^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value));
  }
  if (/^-?\d+(?:\.\d+)?$/.test(filter.value.trim())) return Number(filter.value);
  if (filter.value.trim().toLowerCase() === "true") return true;
  if (filter.value.trim().toLowerCase() === "false") return false;
  return filter.value.trim();
}

function csv(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function HuntQueryStudio({
  schema,
  savedHunts,
  canManageHunts,
  canManageDetections,
  onRuleCreated,
}: {
  schema: HuntingSchema;
  savedHunts: SavedHuntLite[];
  canManageHunts: boolean;
  canManageDetections: boolean;
  onRuleCreated?: (rule: DetectionRule) => void;
}) {
  const [table, setTable] = useState("EndpointEvents");
  const [hours, setHours] = useState(24);
  const [limit, setLimit] = useState(500);
  const [filters, setFilters] = useState<FilterDraft[]>([]);
  const [result, setResult] = useState<HuntResult | null>(null);
  const [resultQueryKey, setResultQueryKey] = useState("");
  const [busy, setBusy] = useState<"run" | "save" | "rule" | "">("");
  const [notice, setNotice] = useState("");
  const [huntName, setHuntName] = useState("Investigate endpoint activity");
  const [visibility, setVisibility] = useState<"private" | "team">("team");
  const [sourceHuntId, setSourceHuntId] = useState("");
  const [ruleName, setRuleName] = useState("Custom endpoint detection");
  const [severity, setSeverity] = useState<"low" | "medium" | "high" | "critical">("high");
  const [scheduleMinutes, setScheduleMinutes] = useState(60);
  const [thresholdCount, setThresholdCount] = useState(1);
  const [suppressionMinutes, setSuppressionMinutes] = useState(60);
  const [mitreTechniques, setMitreTechniques] = useState("");
  const [mitreTactics, setMitreTactics] = useState("");

  const tableDefinition = schema.tables.find((item) => item.name === table) ?? schema.tables[0]!;
  const fields = tableDefinition.fields.map((field) => field.name);
  const query = useMemo<HuntingQueryInput>(
    () => ({
      table,
      timeRangeHours: hours,
      filters: filters
        .filter((filter) => filter.field && filter.value.trim())
        .map((filter) => ({
          field: filter.field,
          operator: filter.operator,
          value: parseFilterValue(filter),
        })),
      project: [],
      limit,
    }),
    [table, hours, filters, limit],
  );
  const queryKey = useMemo(() => JSON.stringify(query), [query]);
  const resultIsCurrent = Boolean(result && resultQueryKey === queryKey);

  function changeTable(value: string) {
    setTable(value);
    setFilters([]);
    setResult(null);
    setResultQueryKey("");
  }

  function addFilter() {
    setFilters((current) => [
      ...current,
      { id: crypto.randomUUID(), field: fields[0] ?? "", operator: "eq", value: "" },
    ]);
  }

  function updateFilter(id: string, patch: Partial<FilterDraft>) {
    setFilters((current) => current.map((filter) => (filter.id === id ? { ...filter, ...patch } : filter)));
  }

  async function runQuery() {
    setBusy("run");
    setNotice("Running bounded query against retained evidence…");
    try {
      const payload = await apiRequest<unknown>(
        API_CONTRACTS.soc.huntingQuery,
        { method: "POST", body: JSON.stringify(query) },
        { idempotencyKey: crypto.randomUUID(), timeoutMs: 30_000 },
      );
      const data = readData<HuntResult>(payload);
      setResult(data);
      setResultQueryKey(queryKey);
      setNotice(
        data.coverage.completeness === "complete"
          ? `Run complete: ${data.rows.length} row(s) in ${data.audit.durationMs}ms with complete declared coverage.`
          : `Run partial: ${data.rows.length} row(s) returned, but coverage is incomplete (${data.coverage.reasons.join(", ") || "bounded source"}). Do not treat zero/missing rows as absence of evidence.`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Hunting query failed.");
    } finally {
      setBusy("");
    }
  }

  async function saveHunt() {
    if (!canManageHunts) return;
    setBusy("save");
    setNotice("Saving current query as a reusable hunt…");
    try {
      const payload = await apiRequest<unknown>(
        API_CONTRACTS.soc.hunts,
        {
          method: "POST",
          body: JSON.stringify({
            name: huntName,
            description: "Detection-engineering hunt created from Hunt Studio.",
            visibility,
            query,
          }),
        },
        { idempotencyKey: crypto.randomUUID() },
      );
      const saved = readMutationResource<{ id: string; name: string }>(payload);
      setSourceHuntId(saved.id);
      setNotice(`Saved hunt “${saved.name}”. It can now be recorded as the provenance of a detection rule.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Saved hunt creation failed.");
    } finally {
      setBusy("");
    }
  }

  async function createRule() {
    if (!canManageDetections) return;
    const evidenceFields = [
      "EventId",
      "SnapshotId",
      "CveId",
      "CommandId",
      "CausalityId",
      "Timestamp",
      "ObservedAt",
      "AssessedAt",
      "FirstObservedAt",
      "LastObservedAt",
      "DeviceId",
      "UserId",
    ].filter((field) => fields.includes(field));
    if (!resultIsCurrent) {
      setNotice(
        result
          ? "The query changed after the inspected run. Re-run the current query before promoting it."
          : "Run the query before promoting it. Detection engineering requires inspected query results.",
      );
      return;
    }
    if (result?.coverage.completeness !== "complete") {
      setNotice(
        "This hunt has partial/truncated coverage. Re-scope the query or increase backend coverage before promoting it to a detection rule.",
      );
      return;
    }
    setBusy("rule");
    setNotice(
      "Creating a draft detection rule. It will remain disabled until validate + backtest + enable gates pass…",
    );
    try {
      const payload = await apiRequest<unknown>(
        API_CONTRACTS.soc.detectionRules,
        {
          method: "POST",
          body: JSON.stringify({
            name: ruleName,
            description: `Promoted from ${table} hunting logic after an inspected run.`,
            sourceHuntId: sourceHuntId || undefined,
            config: {
              query,
              severity,
              mitreTechniques: csv(mitreTechniques),
              mitreTactics: csv(mitreTactics),
              entityFields: ["DeviceId", "UserId"].filter((field) => fields.includes(field)),
              scheduleMinutes,
              lookbackHours: hours,
              thresholdCount,
              suppressionMinutes,
              deduplicationFields: fields.includes("DeviceId")
                ? ["DeviceId"]
                : fields.includes("UserId")
                  ? ["UserId"]
                  : [],
              exceptions: [],
              evidenceFields,
              maxAlertsPerRun: 100,
            },
          }),
        },
        { idempotencyKey: crypto.randomUUID() },
      );
      const rule = readMutationResource<DetectionRule>(payload);
      setNotice(
        `Draft rule “${rule.name}” created as v${rule.currentVersion}. Validate and backtest it before enablement.`,
      );
      onRuleCreated?.(rule);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Detection rule creation failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <ElasticWorkspace ariaLabel="Hunt query and evidence results" className="hunt-query-composition" variant="table-detail">
      <section className="hunt-query-builder">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Query editor</h2>
            <p className="text-xs text-muted-foreground">Structured, bounded and read-only by contract.</p>
          </div>
          <span className="text-xs text-muted-foreground">
            ≤ {schema.maxRows} rows · ≤ {schema.retentionHours}h
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-medium">
            Table
            <select
              className={`${inputClass} mt-1`}
              value={table}
              onChange={(event) => changeTable(event.target.value)}
            >
              {schema.tables.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium">
            Lookback
            <select
              className={`${inputClass} mt-1`}
              value={hours}
              onChange={(event) => {
                const value = Number(event.target.value);
                setHours(value);
                if (scheduleMinutes > value * 60) setScheduleMinutes(Math.max(5, Math.min(60, value * 60)));
              }}
            >
              {[1, 6, 24, 72, 168].map((value) => (
                <option key={value} value={value}>
                  {value}h
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium">
            Row limit
            <select
              className={`${inputClass} mt-1`}
              value={limit}
              onChange={(event) => setLimit(Number(event.target.value))}
            >
              {[100, 250, 500].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{tableDefinition.description}</p>

        <div className="mt-4 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Filters</h3>
          <Button onClick={addFilter} size="sm" variant="ghost">
            <Plus /> Add filter
          </Button>
        </div>
        <div className="mt-2 space-y-2">
          {filters.map((filter) => (
            <div className="grid gap-2 sm:grid-cols-[1fr_120px_1fr_auto]" key={filter.id}>
              <select
                className={inputClass}
                value={filter.field}
                onChange={(event) => updateFilter(filter.id, { field: event.target.value })}
              >
                {fields.map((field) => (
                  <option key={field} value={field}>
                    {field}
                  </option>
                ))}
              </select>
              <select
                className={inputClass}
                value={filter.operator}
                onChange={(event) =>
                  updateFilter(filter.id, { operator: event.target.value as FilterDraft["operator"] })
                }
              >
                {["eq", "neq", "contains", "in", "gte", "lte"].map((operator) => (
                  <option key={operator}>{operator}</option>
                ))}
              </select>
              <input
                className={inputClass}
                placeholder={filter.operator === "in" ? "value1, value2" : "value"}
                value={filter.value}
                onChange={(event) => updateFilter(filter.id, { value: event.target.value })}
              />
              <Button
                aria-label="Remove filter"
                onClick={() => setFilters((current) => current.filter((item) => item.id !== filter.id))}
                size="icon"
                variant="ghost"
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          {!filters.length ? (
            <p className="rounded-lg border border-dashed border-border/70 p-3 text-xs text-muted-foreground">
              No filters. Add one to narrow the hypothesis before production promotion.
            </p>
          ) : null}
        </div>

        <Button className="mt-4 w-full" disabled={busy !== ""} onClick={runQuery}>
          <Play /> {busy === "run" ? "Running…" : "Run query"}
        </Button>

        <div className="mt-5 border-t border-border/70 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Save hunt</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_120px]">
            <input className={inputClass} value={huntName} onChange={(event) => setHuntName(event.target.value)} />
            <select
              className={inputClass}
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as "private" | "team")}
            >
              <option value="private">Private</option>
              <option value="team">Team</option>
            </select>
          </div>
          <Button
            className="mt-2 w-full"
            disabled={!canManageHunts || busy !== ""}
            onClick={saveHunt}
            variant="secondary"
          >
            <Save /> {busy === "save" ? "Saving…" : "Save current hunt"}
          </Button>
          {savedHunts.length ? (
            <label className="mt-3 block text-xs font-medium">
              Rule provenance
              <select
                className={`${inputClass} mt-1`}
                value={sourceHuntId}
                onChange={(event) => setSourceHuntId(event.target.value)}
              >
                <option value="">Direct query</option>
                {savedHunts.map((hunt) => (
                  <option key={hunt.id} value={hunt.id}>
                    {hunt.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="mt-5 border-t border-border/70 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Promote to detection</h3>
          <div className="mt-2 space-y-2">
            <input className={inputClass} value={ruleName} onChange={(event) => setRuleName(event.target.value)} />
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                className={inputClass}
                value={severity}
                onChange={(event) => setSeverity(event.target.value as typeof severity)}
              >
                {["low", "medium", "high", "critical"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
              <select
                className={inputClass}
                value={scheduleMinutes}
                onChange={(event) => setScheduleMinutes(Number(event.target.value))}
              >
                {[5, 15, 30, 60, 360, 1440]
                  .filter((value) => value <= hours * 60)
                  .map((value) => (
                    <option key={value} value={value}>
                      {value < 60
                        ? `${value} min`
                        : value === 60
                          ? "Hourly"
                          : value === 1440
                            ? "Daily"
                            : `${value / 60}h`}
                    </option>
                  ))}
              </select>
              <label className="text-xs">
                Threshold
                <input
                  className={`${inputClass} mt-1`}
                  min={1}
                  type="number"
                  value={thresholdCount}
                  onChange={(event) => setThresholdCount(Number(event.target.value))}
                />
              </label>
              <label className="text-xs">
                Suppression (min)
                <input
                  className={`${inputClass} mt-1`}
                  min={0}
                  type="number"
                  value={suppressionMinutes}
                  onChange={(event) => setSuppressionMinutes(Number(event.target.value))}
                />
              </label>
            </div>
            <input
              className={inputClass}
              placeholder="MITRE techniques, e.g. T1059.001, T1105"
              value={mitreTechniques}
              onChange={(event) => setMitreTechniques(event.target.value)}
            />
            <input
              className={inputClass}
              placeholder="MITRE tactics, e.g. TA0002, TA0011"
              value={mitreTactics}
              onChange={(event) => setMitreTactics(event.target.value)}
            />
          </div>
          <Button
            className="mt-2 w-full"
            disabled={
              !canManageDetections || busy !== "" || !resultIsCurrent || result?.coverage.completeness !== "complete"
            }
            onClick={createRule}
            variant="secondary"
          >
            <ShieldPlus /> {busy === "rule" ? "Creating draft…" : "Create draft detection"}
          </Button>
        </div>
        <p aria-live="polite" className="mt-4 min-h-5 text-xs leading-5 text-muted-foreground" role="status">
          {notice}
        </p>
      </section>
      <HuntResultWorkspace query={query} result={result} resultIsCurrent={resultIsCurrent} />
    </ElasticWorkspace>
  );
}
