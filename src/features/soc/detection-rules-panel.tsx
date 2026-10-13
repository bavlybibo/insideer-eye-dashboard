"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Beaker, CheckCircle2, CirclePause, History, Play, Save, ShieldOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { ElasticWorkspace } from "@/components/layout/elastic-workspace";
import { StatusLabel } from "@/components/ui/badge";
import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type {
  DetectionRule,
  DetectionRuleAction,
  DetectionRuleBacktest,
  DetectionRuleRun,
  DetectionRuleVersion,
} from "@/types/detection-engineering";

type RuleDetail = {
  rule: DetectionRule;
  versions: DetectionRuleVersion[];
  backtests: DetectionRuleBacktest[];
  runs: DetectionRuleRun[];
};

type EditDraft = {
  severity: DetectionRule["severity"];
  scheduleMinutes: number;
  lookbackHours: number;
  thresholdCount: number;
  suppressionMinutes: number;
  maxAlertsPerRun: number;
  mitreTechniques: string;
  mitreTactics: string;
  entityFields: string;
  deduplicationFields: string;
  evidenceFields: string;
  exceptions: string;
  changeSummary: string;
};

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

function readData<T>(payload: unknown): T {
  return (payload as { data: T }).data;
}

function readMutationResource<T>(payload: unknown): T {
  return (payload as { data: { resource: T } }).data.resource;
}

function csv(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function stateTone(state: DetectionRule["state"]): "neutral" | "info" | "success" | "warning" | "danger" {
  if (state === "enabled") return "success";
  if (state === "deprecated") return "neutral";
  if (state === "disabled") return "warning";
  if (state === "testing" || state === "validated") return "info";
  return "neutral";
}

function healthTone(health: DetectionRule["health"]): "neutral" | "info" | "success" | "warning" | "danger" {
  if (health === "healthy") return "success";
  if (health === "query_failing" || health === "excessive_volume") return "danger";
  if (health === "no_data") return "warning";
  return "neutral";
}

function healthLabel(health: DetectionRule["health"]) {
  return health.replaceAll("_", " ");
}

function draftFrom(rule: DetectionRule): EditDraft {
  return {
    severity: rule.severity,
    scheduleMinutes: rule.scheduleMinutes,
    lookbackHours: rule.lookbackHours,
    thresholdCount: rule.thresholdCount,
    suppressionMinutes: rule.suppressionMinutes,
    maxAlertsPerRun: rule.maxAlertsPerRun,
    mitreTechniques: rule.mitreTechniques.join(", "),
    mitreTactics: rule.mitreTactics.join(", "),
    entityFields: rule.entityFields.join(", "),
    deduplicationFields: rule.deduplicationFields.join(", "),
    evidenceFields: rule.evidenceFields.join(", "),
    exceptions: JSON.stringify(rule.exceptions, null, 2),
    changeSummary: "Tune detection rule",
  };
}

function formatTime(value?: string) {
  return value ? new Date(value).toLocaleString() : "—";
}

export function DetectionRulesPanel({
  rules,
  canManage,
  onRuleUpdated,
}: {
  rules: DetectionRule[];
  canManage: boolean;
  onRuleUpdated: (rule: DetectionRule) => void;
}) {
  const [selectedId, setSelectedId] = useState(rules[0]?.id ?? "");
  const [detail, setDetail] = useState<RuleDetail | null>(null);
  const [edit, setEdit] = useState<EditDraft | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const selected = rules.find((rule) => rule.id === selectedId) ?? rules[0];

  useEffect(() => {
    if (!selectedId && rules[0]) setSelectedId(rules[0].id);
  }, [rules, selectedId]);

  async function loadDetail(ruleId: string) {
    setBusy("detail");
    setDetail(null);
    setEdit(null);
    setNotice("");
    try {
      const payload = await apiRequest<unknown>(API_CONTRACTS.soc.detectionRule(ruleId));
      const next = readData<RuleDetail>(payload);
      setDetail(next);
      setEdit(draftFrom(next.rule));
      onRuleUpdated(next.rule);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Rule detail could not be loaded.");
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    if (selected?.id) void loadDetail(selected.id);
    // Selected ID is the stable load boundary; callback identity is intentionally excluded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  async function act(action: DetectionRuleAction) {
    if (!selected) return;
    setBusy(action);
    setNotice("");
    try {
      const payload = await apiRequest<unknown>(
        API_CONTRACTS.soc.detectionRuleActions(selected.id),
        {
          method: "POST",
          body: JSON.stringify({ action, ...(action === "backtest" || action === "test" ? { windowHours: 168 } : {}) }),
        },
        { idempotencyKey: crypto.randomUUID() },
      );
      if (action !== "backtest") onRuleUpdated(readMutationResource<DetectionRule>(payload));
      await loadDetail(selected.id);
      setNotice(
        action === "backtest" ? "Seven-day backtest retained as rule evidence." : `Rule action “${action}” completed.`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Detection rule action failed.");
      setBusy("");
    }
  }

  async function saveVersion() {
    if (!selected || !edit) return;
    setBusy("save");
    setNotice("");
    try {
      const exceptions: DetectionRule["exceptions"] = JSON.parse(
        edit.exceptions || "[]",
      ) as DetectionRule["exceptions"];
      const payload = await apiRequest<unknown>(
        API_CONTRACTS.soc.detectionRule(selected.id),
        {
          method: "PATCH",
          body: JSON.stringify({
            expectedVersion: current.currentVersion,
            changeSummary: edit.changeSummary,
            config: {
              query: { ...current.query, timeRangeHours: edit.lookbackHours },
              severity: edit.severity,
              scheduleMinutes: edit.scheduleMinutes,
              lookbackHours: edit.lookbackHours,
              thresholdCount: edit.thresholdCount,
              suppressionMinutes: edit.suppressionMinutes,
              maxAlertsPerRun: edit.maxAlertsPerRun,
              mitreTechniques: csv(edit.mitreTechniques),
              mitreTactics: csv(edit.mitreTactics),
              entityFields: csv(edit.entityFields),
              deduplicationFields: csv(edit.deduplicationFields),
              evidenceFields: csv(edit.evidenceFields),
              exceptions,
            },
          }),
        },
        { idempotencyKey: crypto.randomUUID() },
      );
      const rule = readMutationResource<DetectionRule>(payload);
      onRuleUpdated(rule);
      await loadDetail(rule.id);
      setNotice(
        `Rule version v${rule.currentVersion} created. Material edits require validation and backtesting again.`,
      );
    } catch (error) {
      setNotice(
        error instanceof SyntaxError
          ? "Exceptions must be valid JSON."
          : error instanceof Error
            ? error.message
            : "Rule version could not be created.",
      );
      setBusy("");
    }
  }

  const current = detail?.rule.id === selected?.id ? detail.rule : selected;
  const latestBacktest = detail?.backtests[0];
  const canEnable = Boolean(
    current &&
      ["testing", "disabled"].includes(current.state) &&
      current.lastValidatedVersion === current.currentVersion &&
      current.lastBacktestVersion === current.currentVersion &&
      !["query_failing", "excessive_volume"].includes(current.health),
  );
  const actions = useMemo(
    () => [
      {
        id: "validate" as const,
        label: "Validate",
        icon: CheckCircle2,
        disabled: !current || !["draft", "validated", "disabled"].includes(current.state),
      },
      {
        id: "backtest" as const,
        label: "Backtest 7d",
        icon: Beaker,
        disabled: !current || current.state === "deprecated",
      },
      {
        id: "test" as const,
        label: "Test",
        icon: Activity,
        disabled:
          !current ||
          !["validated", "disabled"].includes(current.state) ||
          current.lastValidatedVersion !== current.currentVersion,
      },
      { id: "enable" as const, label: "Enable", icon: Play, disabled: !canEnable },
      {
        id: "disable" as const,
        label: "Disable",
        icon: CirclePause,
        disabled: !current || !["validated", "testing", "enabled"].includes(current.state),
      },
      {
        id: "deprecate" as const,
        label: "Deprecate",
        icon: ShieldOff,
        disabled: !current || current.state === "deprecated",
      },
    ],
    [canEnable, current],
  );

  if (!rules.length)
    return (
      <div className="p-4">
        <DataState
          state="observed-zero"
          title="No detection rules yet"
          description="Run a hunt, inspect the evidence, then create a draft detection. Production enablement remains gated by validation and backtesting."
        />
      </div>
    );

  return (
    <ElasticWorkspace ariaLabel="Detection rule table and selected rule detail" className="detection-rule-workspace" variant="table-detail">
      <section className="min-w-0 border-b border-border/70 p-4 xl:border-b-0 xl:border-r">
        <div className="mb-3">
          <h2 className="text-sm font-semibold">Detection rules</h2>
          <p className="text-xs text-muted-foreground">
            Versioned lifecycle, explicit health and bounded production scheduling.
          </p>
        </div>
        <DataTable<(typeof rules)[number]>
          ariaLabel="Detection rules"
          columns={[
            {
              key: "rule",
              header: "Rule",
              cell: (rule) => (
                <button
                  className="text-left font-medium hover:text-primary"
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedId(rule.id);
                  }}
                  type="button"
                >
                  {rule.name}
                  <small className="block text-muted-foreground">
                    v{rule.currentVersion} · {rule.ownerId}
                  </small>
                </button>
              ),
            },
            { key: "version", header: "Version", cell: (rule) => `v${rule.currentVersion}` },
            {
              key: "state",
              header: "State",
              cell: (rule) => <StatusLabel tone={stateTone(rule.state)}>{rule.state}</StatusLabel>,
            },
            {
              key: "health",
              header: "Health",
              cell: (rule) => <StatusLabel tone={healthTone(rule.health)}>{healthLabel(rule.health)}</StatusLabel>,
            },
            { key: "severity", header: "Severity", cell: (rule) => rule.severity },
            {
              key: "validation",
              header: "Validation",
              cell: (rule) =>
                rule.lastValidatedVersion === rule.currentVersion ? (
                  <StatusLabel tone="success">current</StatusLabel>
                ) : (
                  <StatusLabel tone="warning">required</StatusLabel>
                ),
            },
            {
              key: "backtest",
              header: "Backtest",
              cell: (rule) =>
                rule.lastBacktestVersion === rule.currentVersion ? (
                  <StatusLabel tone="success">current</StatusLabel>
                ) : (
                  <StatusLabel tone="warning">required</StatusLabel>
                ),
            },
            { key: "lastRun", header: "Last run", cell: (rule) => formatTime(rule.lastRunAt) },
            {
              key: "production",
              header: "Production",
              cell: (rule) => (
                <StatusLabel tone={rule.state === "enabled" ? "success" : "neutral"}>
                  {rule.state === "enabled" ? "enabled" : "not enabled"}
                </StatusLabel>
              ),
            },
          ]}
          density="compact"
          getRowKey={(rule) => rule.id}
          onRowClick={(rule) => setSelectedId(rule.id)}
          rowAriaSelected={(rule) => rule.id === current?.id}
          rowClassName={(rule) => (rule.id === current?.id ? "bg-muted/30" : undefined)}
          rows={rules}
          showFieldbar={false}
        />
        </section>
      <section className="min-w-0 p-4">
        {!current || busy === "detail" ? <DataState compact state="loading" title="Loading rule evidence" /> : null}
        {current && busy !== "detail" ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">{current.name}</h2>
                  <StatusLabel tone={stateTone(current.state)}>{current.state}</StatusLabel>
                  <StatusLabel tone={healthTone(current.health)}>{healthLabel(current.health)}</StatusLabel>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  v{current.currentVersion} · owner {current.ownerId} · {current.query.table}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {actions.map(({ id, label, icon: Icon, disabled }) => (
                  <Button
                    disabled={!canManage || Boolean(disabled) || busy !== ""}
                    key={id}
                    onClick={() => void act(id)}
                    size="sm"
                    variant={id === "enable" ? "primary" : "secondary"}
                  >
                    <Icon />
                    {busy === id ? "Working…" : label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-4">
              <div className="rounded-xl border border-border/70 p-3">
                <span className="text-xs text-muted-foreground">Backtest</span>
                <strong className="mt-1 block text-sm">
                  {latestBacktest
                    ? `Last ${Math.round(latestBacktest.windowHours / 24)}d: ${latestBacktest.matchCount} matches`
                    : "Not run"}
                </strong>
                <small className="text-muted-foreground">
                  {latestBacktest
                    ? `${latestBacktest.distinctDevices} devices · ${latestBacktest.distinctUsers} users`
                    : "Required before enablement"}
                </small>
              </div>
              <div className="rounded-xl border border-border/70 p-3">
                <span className="text-xs text-muted-foreground">Last run</span>
                <strong className="mt-1 block text-sm">{formatTime(current.lastRunAt)}</strong>
                <small className="text-muted-foreground">
                  {current.lastRunDurationMs === undefined
                    ? "No runtime evidence"
                    : `${current.lastRunDurationMs}ms · ${current.lastRunMatchCount ?? 0} matches`}
                </small>
              </div>
              <div className="rounded-xl border border-border/70 p-3">
                <span className="text-xs text-muted-foreground">MITRE</span>
                <strong className="mt-1 block text-sm">
                  {current.mitreTechniques.length + current.mitreTactics.length || "—"} mappings
                </strong>
                <small className="text-muted-foreground">
                  {[...current.mitreTechniques, ...current.mitreTactics].slice(0, 3).join(" · ") ||
                    "No mapping supplied"}
                </small>
              </div>
              <div className="rounded-xl border border-border/70 p-3">
                <span className="text-xs text-muted-foreground">Noise controls</span>
                <strong className="mt-1 block text-sm">Cap {current.maxAlertsPerRun}/run</strong>
                <small className="text-muted-foreground">
                  threshold {current.thresholdCount} · suppress {current.suppressionMinutes}m
                </small>
              </div>
            </div>

            {current.lastError ? (
              <div className="mt-3">
                <DataState compact state="error" title="Rule execution needs review" description={current.lastError} />
              </div>
            ) : null}

            <details className="mt-4 rounded-xl border border-border/70" open>
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Versioned rule configuration</summary>
              {edit ? (
                <div className="grid gap-3 border-t border-border/70 p-4 md:grid-cols-2">
                  <label className="text-xs">
                    Severity
                    <select
                      className={`${inputClass} mt-1`}
                      value={edit.severity}
                      onChange={(event) => setEdit({ ...edit, severity: event.target.value as EditDraft["severity"] })}
                    >
                      {["low", "medium", "high", "critical"].map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs">
                    Schedule minutes
                    <input
                      className={`${inputClass} mt-1`}
                      min={5}
                      type="number"
                      value={edit.scheduleMinutes}
                      onChange={(event) => setEdit({ ...edit, scheduleMinutes: Number(event.target.value) })}
                    />
                  </label>
                  <label className="text-xs">
                    Lookback hours
                    <input
                      className={`${inputClass} mt-1`}
                      max={168}
                      min={1}
                      type="number"
                      value={edit.lookbackHours}
                      onChange={(event) => setEdit({ ...edit, lookbackHours: Number(event.target.value) })}
                    />
                  </label>
                  <label className="text-xs">
                    Threshold
                    <input
                      className={`${inputClass} mt-1`}
                      min={1}
                      type="number"
                      value={edit.thresholdCount}
                      onChange={(event) => setEdit({ ...edit, thresholdCount: Number(event.target.value) })}
                    />
                  </label>
                  <label className="text-xs">
                    Suppression minutes
                    <input
                      className={`${inputClass} mt-1`}
                      min={0}
                      type="number"
                      value={edit.suppressionMinutes}
                      onChange={(event) => setEdit({ ...edit, suppressionMinutes: Number(event.target.value) })}
                    />
                  </label>
                  <label className="text-xs">
                    Maximum alerts/run
                    <input
                      className={`${inputClass} mt-1`}
                      max={150}
                      min={1}
                      type="number"
                      value={edit.maxAlertsPerRun}
                      onChange={(event) => setEdit({ ...edit, maxAlertsPerRun: Number(event.target.value) })}
                    />
                  </label>
                  <label className="text-xs md:col-span-2">
                    MITRE techniques
                    <input
                      className={`${inputClass} mt-1`}
                      value={edit.mitreTechniques}
                      onChange={(event) => setEdit({ ...edit, mitreTechniques: event.target.value })}
                    />
                  </label>
                  <label className="text-xs md:col-span-2">
                    MITRE tactics
                    <input
                      className={`${inputClass} mt-1`}
                      value={edit.mitreTactics}
                      onChange={(event) => setEdit({ ...edit, mitreTactics: event.target.value })}
                    />
                  </label>
                  <label className="text-xs">
                    Entity fields
                    <input
                      className={`${inputClass} mt-1`}
                      value={edit.entityFields}
                      onChange={(event) => setEdit({ ...edit, entityFields: event.target.value })}
                    />
                  </label>
                  <label className="text-xs">
                    Deduplication fields
                    <input
                      className={`${inputClass} mt-1`}
                      value={edit.deduplicationFields}
                      onChange={(event) => setEdit({ ...edit, deduplicationFields: event.target.value })}
                    />
                  </label>
                  <label className="text-xs md:col-span-2">
                    Evidence fields
                    <input
                      className={`${inputClass} mt-1`}
                      value={edit.evidenceFields}
                      onChange={(event) => setEdit({ ...edit, evidenceFields: event.target.value })}
                    />
                  </label>
                  <label className="text-xs md:col-span-2">
                    Exceptions JSON
                    <textarea
                      className={`${inputClass} mt-1 min-h-28 font-mono`}
                      value={edit.exceptions}
                      onChange={(event) => setEdit({ ...edit, exceptions: event.target.value })}
                    />
                  </label>
                  <label className="text-xs md:col-span-2">
                    Change summary
                    <input
                      className={`${inputClass} mt-1`}
                      value={edit.changeSummary}
                      onChange={(event) => setEdit({ ...edit, changeSummary: event.target.value })}
                    />
                  </label>
                  <div className="md:col-span-2">
                    <Button
                      disabled={!canManage || current.state === "deprecated" || busy !== ""}
                      onClick={() => void saveVersion()}
                    >
                      <Save />
                      {busy === "save" ? "Saving…" : "Create new version"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </details>

            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <section className="rounded-xl border border-border/70 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <History className="size-4" />
                  <h3 className="text-sm font-semibold">Version history</h3>
                </div>
                <div className="space-y-2">
                  {detail?.versions.slice(0, 8).map((version) => (
                    <div className="rounded-lg border border-border/60 p-2 text-xs" key={version.version}>
                      <div className="flex justify-between gap-3">
                        <strong>
                          v{version.version} · {version.state}
                        </strong>
                        <span className="text-muted-foreground">{formatTime(version.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {version.changeSummary} · {version.createdBy}
                      </p>
                    </div>
                  ))}
                  {!detail?.versions.length ? (
                    <p className="text-xs text-muted-foreground">No version history loaded.</p>
                  ) : null}
                </div>
              </section>
              <section className="rounded-xl border border-border/70 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Beaker className="size-4" />
                  <h3 className="text-sm font-semibold">Backtest evidence</h3>
                </div>
                <div className="space-y-2">
                  {detail?.backtests.slice(0, 8).map((backtest) => (
                    <div className="rounded-lg border border-border/60 p-2 text-xs" key={backtest.id}>
                      <div className="flex justify-between gap-3">
                        <strong>
                          {backtest.windowHours}h · {backtest.matchCount} matches
                        </strong>
                        <StatusLabel tone={backtest.volumeState === "excessive" ? "danger" : "success"}>
                          {backtest.volumeState}
                        </StatusLabel>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {backtest.rawRowCount} rows · {backtest.excludedRowCount} excluded · {backtest.distinctDevices}{" "}
                        devices · {backtest.distinctUsers} users · {backtest.durationMs}ms
                      </p>
                    </div>
                  ))}
                  {!detail?.backtests.length ? (
                    <p className="text-xs text-muted-foreground">No backtest evidence retained yet.</p>
                  ) : null}
                </div>
              </section>
            </div>
            <p aria-live="polite" className="mt-4 min-h-5 text-xs text-muted-foreground" role="status">
              {notice}
            </p>
          </>
        ) : null}
      </section>
    </ElasticWorkspace>
  );
}
