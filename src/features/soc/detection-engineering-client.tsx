"use client";

import { useState } from "react";
import { Activity, CheckCircle2, CircleDashed, ListChecks, Target, Telescope } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DataState } from "@/components/ui/data-state";
import { DetectionRulesPanel } from "@/features/soc/detection-rules-panel";
import { DetectionEfficacyPanel } from "@/features/soc/detection-efficacy-panel";
import { HuntQueryStudio } from "@/features/soc/hunt-query-studio";
import type { getHuntingSchema } from "@/services/agent-hunting.service";
import type { DetectionEngineeringOverview, DetectionRule } from "@/types/detection-engineering";

type HuntingSchema = ReturnType<typeof getHuntingSchema>;

type TabId = "hunt" | "rules" | "runs" | "efficacy";

export function DetectionEngineeringClient({
  initialData,
  schema,
  canManageHunts,
  canManageDetections,
}: {
  initialData: DetectionEngineeringOverview;
  schema: HuntingSchema;
  canManageHunts: boolean;
  canManageDetections: boolean;
}) {
  const [tab, setTab] = useState<TabId>("rules");
  const [rules, setRules] = useState(initialData.rules);
  const tabs: Array<{ id: TabId; label: string; icon: typeof Telescope }> = [
    { id: "hunt", label: "Hunt Studio", icon: Telescope },
    { id: "rules", label: "Detection Rules", icon: ListChecks },
    { id: "runs", label: "Rule Runs", icon: Activity },
    { id: "efficacy", label: "Efficacy", icon: Target },
  ];

  function upsertRule(rule: DetectionRule) {
    setRules((current) => [rule, ...current.filter((item) => item.id !== rule.id)]);
  }

  const readiness = [
    { label: "Draft", pass: rules.length > 0, detail: `${rules.length} rule(s)` },
    {
      label: "Validate",
      pass: rules.some((rule) => Boolean(rule.lastValidatedAt)),
      detail: `${rules.filter((rule) => rule.lastValidatedAt).length} proven`,
    },
    {
      label: "Backtest",
      pass: initialData.recentBacktests.length > 0,
      detail: `${initialData.recentBacktests.length} retained`,
    },
    {
      label: "Noise check",
      pass: initialData.recentBacktests.some((run) => run.volumeState === "normal"),
      detail: initialData.recentBacktests.some((run) => run.volumeState === "excessive")
        ? "Volume exceptions present"
        : "Normal proof present",
    },
    {
      label: "Efficacy",
      pass: initialData.efficacyRuns.length > 0,
      detail: `${initialData.efficacyRuns.length} run(s)`,
    },
    {
      label: "Production",
      pass: rules.some((rule) => rule.state === "enabled" && rule.health === "healthy"),
      detail: `${rules.filter((rule) => rule.state === "enabled").length} enabled`,
    },
  ];

  return (
    <section className="detection-engineering-workbench">
      <div className="detection-proof-pipeline" aria-label="Detection production readiness pipeline">
        <header>
          <span>Production readiness proof</span>
          <small>Later stages never imply missing earlier proof.</small>
        </header>
        <ol>
          {readiness.map((stage, index) => (
            <li data-state={stage.pass ? "complete" : "pending"} key={stage.label}>
              {stage.pass ? <CheckCircle2 /> : <CircleDashed />}
              <span>
                <strong>{stage.label}</strong>
                <small>{stage.detail}</small>
              </span>
              {index < readiness.length - 1 ? <i /> : null}
            </li>
          ))}
        </ol>
      </div>
      <div className="detection-workbench-tabs" role="tablist" aria-label="Detection engineering views">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <Button
              aria-selected={tab === item.id}
              key={item.id}
              onClick={() => setTab(item.id)}
              role="tab"
              size="sm"
              variant={tab === item.id ? "secondary" : "ghost"}
            >
              <Icon /> {item.label}
            </Button>
          );
        })}
      </div>

      {tab === "hunt" ? (
        <HuntQueryStudio
          canManageDetections={canManageDetections}
          canManageHunts={canManageHunts}
          onRuleCreated={(rule) => {
            upsertRule(rule);
            setTab("rules");
          }}
          savedHunts={initialData.savedHunts}
          schema={schema}
        />
      ) : null}

      {tab === "rules" ? (
        <DetectionRulesPanel canManage={canManageDetections} onRuleUpdated={upsertRule} rules={rules} />
      ) : null}

      {tab === "runs" ? (
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold">Recent scheduled rule runs</h2>
              <p className="text-xs text-muted-foreground">Execution evidence retained separately from alert state.</p>
            </div>
            <span className="text-xs text-muted-foreground">{initialData.recentRuns.length} retained</span>
          </div>
          <DataTable<(typeof initialData.recentRuns)[number]>
            ariaLabel="Recent scheduled rule runs"
            columns={[
              { key: "started", header: "Started", cell: (run) => new Date(run.startedAt).toLocaleString() },
              {
                key: "rule",
                header: "Rule",
                cell: (run) => rules.find((rule) => rule.id === run.ruleId)?.name ?? run.ruleId,
              },
              { key: "version", header: "Version", cell: (run) => `v${run.ruleVersion}` },
              { key: "state", header: "State", cell: (run) => run.state },
              { key: "rows", header: "Rows", cell: (run) => run.rawRowCount },
              { key: "matches", header: "Matches", cell: (run) => run.matchCount },
              { key: "emitted", header: "Emitted", cell: (run) => run.emittedCount },
              { key: "suppressed", header: "Suppressed", cell: (run) => run.suppressedCount },
              { key: "duration", header: "Duration", cell: (run) => `${run.durationMs}ms` },
              {
                key: "error",
                header: "Error",
                cell: (run) => (
                  <span className="block max-w-[280px] truncate" title={run.error ?? undefined}>
                    {run.error ?? "—"}
                  </span>
                ),
              },
            ]}
            density="compact"
            emptyState={
              <DataState
                compact
                state="no-data-window"
                title="No scheduled runs retained"
                description="No scheduled detection rule run evidence exists in the retained window."
              />
            }
            getRowKey={(run) => run.id}
            rows={initialData.recentRuns}
            showFieldbar={false}
          />
        </div>
      ) : null}

      {tab === "efficacy" ? <DetectionEfficacyPanel runs={initialData.efficacyRuns} /> : null}
    </section>
  );
}
