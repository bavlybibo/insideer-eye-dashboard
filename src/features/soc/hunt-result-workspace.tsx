"use client";

import { ArrowRight, Clock3, Database, Fingerprint, TableProperties } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type KeyboardEvent } from "react";

import { ContextRail, ForensicDepth } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import type { HuntingQueryInput } from "@/types/agent-control-plane";

export type HuntResult = {
  schema: Array<{ name: string; type: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  coverage: {
    completeness: "complete" | "partial";
    requestedTimeRangeHours: number;
    effectiveTimeRangeHours: number;
    recordsExamined: number;
    matchingRecordsBeforeResultLimit: number;
    returnedRecords: number;
    sourceLimit: number;
    sourceTruncated: boolean;
    resultLimit: number;
    resultTruncated: boolean;
    reasons: string[];
  };
  audit: { rowCount: number; durationMs: number };
};

function scalar(value: unknown): string | number | boolean | null {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null
    ? value
    : null;
}

function timestampValue(row: Record<string, unknown>) {
  const key = Object.keys(row).find((field) =>
    /^(timestamp|observedat|assessedat|firstobservedat|lastobservedat)$/i.test(field),
  );
  const value = key ? scalar(row[key]) : null;
  return typeof value === "string" ? value : undefined;
}

function pivotHref(field: string, value: string | number | boolean | null, query: HuntingQueryInput) {
  if (value === null || value === "") return undefined;
  const context = `/soc/hunting?table=${encodeURIComponent(query.table)}&windowHours=${query.timeRangeHours}`;
  const origin = encodeURIComponent(context);
  if (field === "DeviceId") return `/devices/${encodeURIComponent(String(value))}?origin=${origin}`;
  if (field === "UserId") return `/users/${encodeURIComponent(String(value))}?origin=${origin}`;
  if (field === "EventId") return `/alerts?event=${encodeURIComponent(String(value))}&origin=${origin}`;
  if (field === "RuleId")
    return `/soc/hunting?rule=${encodeURIComponent(String(value))}&windowHours=${query.timeRangeHours}&origin=${origin}`;
  return undefined;
}

export function HuntResultWorkspace({
  result,
  resultIsCurrent,
  query,
}: {
  result: HuntResult | null;
  resultIsCurrent: boolean;
  query: HuntingQueryInput;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selected = result?.rows[selectedIndex] ?? result?.rows[0];
  const resultColumns = result?.schema.map((column) => column.name) ?? [];
  const timestamps = useMemo(
    () =>
      result?.rows
        .map(timestampValue)
        .filter((value): value is string => Boolean(value))
        .sort() ?? [],
    [result],
  );
  const entityFields = resultColumns.filter((field) =>
    ["DeviceId", "UserId", "ProcessEntityId", "CausalityId", "EventId", "RuleId"].includes(field),
  );
  const distinctEntities = new Set(
    result?.rows
      .flatMap((row) =>
        entityFields.map((field) => scalar(row[field])).filter((value) => value !== null && value !== ""),
      )
      .map(String) ?? [],
  );

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (!result?.rows.length || !["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const target = event.target as HTMLElement;
    if (target.matches("input, textarea, select, button, a, [contenteditable='true']")) return;
    event.preventDefault();
    if (event.key === "Home") setSelectedIndex(0);
    else if (event.key === "End") setSelectedIndex(result.rows.length - 1);
    else
      setSelectedIndex((current) =>
        event.key === "ArrowDown" ? Math.min(result.rows.length - 1, current + 1) : Math.max(0, current - 1),
      );
  }

  return (
    <section className="hunt-result-workspace" aria-labelledby="hunt-results-title">
      <header>
        <div>
          <span>Evidence return</span>
          <h2 id="hunt-results-title">Result story and raw evidence</h2>
        </div>
        {result ? (
          <StatusLabel tone={resultIsCurrent && result.coverage.completeness === "complete" ? "success" : "warning"}>
            {!resultIsCurrent ? "Query changed" : result.coverage.completeness}
          </StatusLabel>
        ) : null}
      </header>
      {!result ? (
        <DataState
          compact
          state="not-collected"
          title="Query evidence not collected"
          description="Run a bounded hunt to inspect matching evidence. No result story is generated before rows exist."
        />
      ) : null}
      {result ? (
        <>
          <div className="hunt-result-story" data-testid="hunt-result-story">
            <div>
              <Clock3 />
              <span>
                <small>Observed envelope</small>
                <strong>
                  {timestamps.length ? `${timestamps[0]} → ${timestamps.at(-1)}` : "Timestamp field unavailable"}
                </strong>
              </span>
            </div>
            <div>
              <Database />
              <span>
                <small>Coverage</small>
                <strong>
                  {result.coverage.completeness} · {result.coverage.recordsExamined} examined
                </strong>
              </span>
            </div>
            <div>
              <TableProperties />
              <span>
                <small>Returned shape</small>
                <strong>
                  {result.rows.length} rows · {resultColumns.length} fields
                </strong>
              </span>
            </div>
            <div>
              <Fingerprint />
              <span>
                <small>Explicit entity references</small>
                <strong>
                  {distinctEntities.size} distinct · {entityFields.length} fields
                </strong>
              </span>
            </div>
          </div>

          <div className="hunt-result-layout">
            <div
              className="min-w-0"
              onKeyDown={move}
              tabIndex={0}
              aria-label="Hunt results. Use arrow keys to move selected evidence row."
            >
              <ForensicDepth open summary="Raw hunt results">
                <div className="max-h-[640px] overflow-auto">
                  <DataTable<(typeof result.rows)[number]>
                    ariaLabel="Hunt query results"
                    columns={resultColumns.map((column) => ({
                      key: column,
                      header: column,
                      cell: (row: Record<string, unknown>) => {
                        const value = scalar(row[column]);
                        const href = pivotHref(column, value, query);
                        return href ? (
                          <Link className="text-primary hover:underline" href={href}>
                            {String(value)}
                          </Link>
                        ) : (
                          <span>{value === null ? "—" : String(value)}</span>
                        );
                      },
                    }))}
                    density="dense"
                    emptyState={
                      <DataState
                        compact
                        state={result.coverage.completeness === "complete" ? "observed-zero" : "unknown"}
                        title={
                          result.coverage.completeness === "complete"
                            ? "0 matching records"
                            : "No returned records · coverage incomplete"
                        }
                        description={
                          result.coverage.completeness === "complete"
                            ? "The query completed its declared source/window coverage and returned zero matching evidence."
                            : `The query was bounded by ${result.coverage.reasons.join(", ") || "source limits"}; zero returned rows are not proof of zero evidence.`
                        }
                      />
                    }
                    getRowKey={(row) => String(row.EventId ?? row.CausalityId ?? JSON.stringify(row))}
                    onRowClick={(row) => setSelectedIndex(result.rows.indexOf(row))}
                    rowAriaSelected={(row) => row === selected}
                    rowClassName={(row) => (row === selected ? "is-selected" : undefined)}
                    rows={result.rows}
                    showFieldbar={false}
                  />
                </div>
              </ForensicDepth>
            </div>
            <ContextRail
              eyebrow="Selected evidence"
              title={
                selected
                  ? String(selected.EventId ?? selected.CausalityId ?? `Row ${selectedIndex + 1}`)
                  : "No row selected"
              }
            >
              {selected ? (
                <div className="hunt-selected-fields">
                  {Object.entries(selected).map(([field, raw]) => {
                    const value = scalar(raw);
                    const href = pivotHref(field, value, query);
                    return (
                      <div key={field}>
                        <span>{field}</span>
                        {href ? (
                          <Link href={href}>
                            {String(value)} <ArrowRight />
                          </Link>
                        ) : (
                          <strong>{value === null ? "Unavailable" : String(value)}</strong>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <DataState
                  compact
                  state="observed-zero"
                  title="0 returned rows"
                  description="The selected query returned no row to inspect."
                />
              )}
            </ContextRail>
          </div>
        </>
      ) : null}
    </section>
  );
}
