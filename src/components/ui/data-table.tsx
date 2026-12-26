"use client";

import { ChevronRight, ExternalLink, ScanLine } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { cn } from "@/lib/utils";

export type DataTableColumn<T> = {
  key: string;
  header: React.ReactNode;
  mobileLabel?: string;
  cell: (row: T) => React.ReactNode;
  priority?: "primary" | "secondary";
  className?: string;
};

export function DataTable<T>({
  rows,
  columns,
  getRowKey,
  getRowLabel,
  onRowClick,
  density = "comfortable",
  ariaLabel,
  renderExpandedRow,
  expandedRowKey,
  onExpandedRowChange,
  emptyState,
  showFieldbar = true,
  fieldDescription,
  className,
  desktopWrapperClassName,
  hideMobile = false,
  mobileClassName,
  rowClassName,
  rowAriaSelected,
}: {
  rows: T[];
  columns: DataTableColumn<T>[];
  getRowKey: (row: T) => string;
  getRowLabel?: (row: T) => string;
  onRowClick?: (row: T) => void;
  density?: "comfortable" | "compact" | "dense";
  ariaLabel: string;
  renderExpandedRow?: (row: T) => React.ReactNode;
  expandedRowKey?: string | null;
  onExpandedRowChange?: (rowKey: string | null, row: T) => void;
  emptyState?: React.ReactNode;
  showFieldbar?: boolean;
  fieldDescription?: string;
  className?: string;
  desktopWrapperClassName?: string;
  hideMobile?: boolean;
  mobileClassName?: string;
  rowClassName?: (row: T) => string | undefined;
  rowAriaSelected?: (row: T) => boolean | undefined;
}) {
  const [internalExpandedKey, setInternalExpandedKey] = React.useState<string | null>(null);
  const controlled = expandedRowKey !== undefined;
  const activeExpandedKey = controlled ? expandedRowKey : internalExpandedKey;

  function toggleExpanded(row: T) {
    if (!renderExpandedRow) return;
    const rowKey = getRowKey(row);
    const next = activeExpandedKey === rowKey ? null : rowKey;
    if (!controlled) setInternalExpandedKey(next);
    onExpandedRowChange?.(next, row);
  }

  const labelFor = (row: T) => getRowLabel?.(row) ?? getRowKey(row);

  return (
    <section
      className={cn(
        showFieldbar && "reality-table-shell overflow-hidden rounded-2xl border border-border/70 bg-card/78 shadow-[var(--shadow-md)]",
        !showFieldbar && "min-w-0",
        className,
      )}
      aria-label={`${ariaLabel} workspace`}
    >
      {showFieldbar ? (
        <div className="reality-table-fieldbar">
          <span className="inline-flex min-w-0 items-center gap-2">
            <span className="entity-halo size-7 shrink-0" aria-hidden="true">
              <span className="entity-halo-core">
                <ScanLine className="size-3 text-primary" />
              </span>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">{ariaLabel}</span>
              {fieldDescription && <span className="block text-xs text-muted-foreground">{fieldDescription}</span>}
            </span>
          </span>
          <span className="reality-table-count">{rows.length} visible</span>
        </div>
      ) : null}

      {!rows.length ? <div className={cn(showFieldbar && "p-3 sm:p-4")}>{emptyState ?? <DataState compact state="unknown" title="No rows to display" description="This table did not receive enough source-state evidence to claim that zero records were observed." />}</div> : null}

      {rows.length && !hideMobile ? (
        <div className={cn("data-table-mobile-list grid gap-3 md:hidden", mobileClassName)} role="list" aria-label={`${ariaLabel} cards`}>
          {rows.map((row) => {
            const rowKey = getRowKey(row);
            const expanded = activeExpandedKey === rowKey;
            return (
              <article className="data-table-mobile-card rounded-2xl border border-border/70 bg-card/92 p-4 shadow-[var(--shadow-sm)]" key={rowKey} role="listitem">
                <dl className="grid gap-3">
                  {columns.map((column) => (
                    <div className="grid grid-cols-[minmax(7rem,38%)_minmax(0,1fr)] gap-3" key={column.key}>
                      <dt className="text-xs font-medium text-muted-foreground">{column.mobileLabel ?? (typeof column.header === "string" ? column.header : column.key)}</dt>
                      <dd className="min-w-0 text-sm text-foreground">{column.cell(row)}</dd>
                    </div>
                  ))}
                </dl>
                {(renderExpandedRow || onRowClick) ? (
                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
                    {renderExpandedRow ? (
                      <Button aria-expanded={expanded} onClick={() => toggleExpanded(row)} size="sm" type="button" variant="secondary">
                        <ChevronRight className={cn("transition-transform", expanded && "rotate-90")} />
                        {expanded ? "Hide details" : "Show details"}
                      </Button>
                    ) : null}
                    {onRowClick ? (
                      <Button onClick={() => onRowClick(row)} size="sm" type="button" variant="primary">
                        Open {labelFor(row)} <ExternalLink />
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {expanded && renderExpandedRow ? <div className="mt-4 border-t border-border/60 pt-4">{renderExpandedRow(row)}</div> : null}
              </article>
            );
          })}
        </div>
      ) : null}

      {rows.length ? (
        <div className={cn("overflow-x-auto", hideMobile ? "block" : "hidden md:block", desktopWrapperClassName)}>
          <table aria-label={ariaLabel} className="reality-table min-w-full border-collapse text-left text-sm">
            <thead className="reality-table-header sticky top-0 z-10 bg-card/95 text-xs font-semibold uppercase tracking-[0.055em] text-muted-foreground backdrop-blur">
              <tr>
                {renderExpandedRow ? <th className="w-10 px-2 py-3"><span className="sr-only">Focus row</span></th> : null}
                {columns.map((column) => (
                  <th className={cn("whitespace-nowrap px-4 py-3 font-medium", column.className)} key={column.key} scope="col">
                    {column.header}
                  </th>
                ))}
                {onRowClick ? <th className="w-12 px-3 py-3"><span className="sr-only">Open row</span></th> : null}
              </tr>
            </thead>
            <tbody className="ie-divided-list/65">
              {rows.map((row) => {
                const rowKey = getRowKey(row);
                const expanded = activeExpandedKey === rowKey;
                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      aria-selected={rowAriaSelected?.(row)}
                      className={cn("reality-table-row", expanded && "reality-table-row-expanded", rowClassName?.(row))}
                      onClick={onRowClick ? (event) => {
                        if (!(event.target as Element).closest("button,a,input,select,textarea,label,[role=button]")) onRowClick(row);
                      } : undefined}
                    >
                      {renderExpandedRow ? (
                        <td className="w-10 px-2 py-2">
                          <button aria-expanded={expanded} aria-label={`${expanded ? "Collapse" : "Focus on"} ${labelFor(row)}`} className="grid size-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70" onClick={(event) => { event.stopPropagation(); toggleExpanded(row); }} type="button">
                            <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} />
                          </button>
                        </td>
                      ) : null}
                      {columns.map((column) => (
                        <td className={cn(density === "dense" ? "px-3 py-2" : density === "compact" ? "px-4 py-3" : "px-4 py-[1.125rem]", column.className)} key={column.key}>
                          {column.cell(row)}
                        </td>
                      ))}
                      {onRowClick ? (
                        <td className="px-3 py-2 text-right">
                          <button aria-label={`Open ${labelFor(row)}`} className="grid size-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70" onClick={(event) => { event.stopPropagation(); onRowClick(row); }} type="button">
                            <ExternalLink className="size-4" />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                    {expanded && renderExpandedRow ? (
                      <tr>
                        <td className="reality-table-expanded-cell" colSpan={columns.length + 1 + (onRowClick ? 1 : 0)}>
                          <div className="reality-table-expanded-content">{renderExpandedRow(row)}</div>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
