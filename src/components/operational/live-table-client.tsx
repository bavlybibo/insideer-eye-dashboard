"use client";

import { isValidElement, useState, type ReactNode } from "react";

import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";

type LiveTableRow = {
  key: string;
  cells: ReactNode[];
};

export function LiveTableClient({ headers, rows, empty }: { headers: string[]; rows: ReactNode[][]; empty: string }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const text = (node: ReactNode): string => {
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(text).join(" ");
    if (isValidElement<{ children?: ReactNode }>(node)) return text(node.props.children);
    return "";
  };
  const needle = query.trim().toLocaleLowerCase();
  const tableRows = rows
    .map((cells, index) => ({ key: `row-${index}`, cells, text: cells.map(text) }))
    .filter((row) => !needle || row.text.join(" ").toLocaleLowerCase().includes(needle));
  if (sort)
    tableRows.sort(
      (a, b) =>
        (sort.descending ? -1 : 1) *
        (a.text[sort.column] ?? "").localeCompare(b.text[sort.column] ?? "", undefined, { numeric: true }),
    );

  return (
    <div>
      <div className="analyst-table-tools">
        <label>
          <span className="sr-only">Search retained records</span>
          <input
            type="search"
            placeholder="Search these records…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span role="status">
          {tableRows.length} of {rows.length} records
        </span>
      </div>
      <DataTable<LiveTableRow>
        ariaLabel="Provider-observed records"
        columns={headers.map((header, index) => ({
          key: `${header}-${index}`,
          header: (
            <button
              type="button"
              className="analyst-sort"
              aria-label={`Sort by ${header}`}
              aria-pressed={sort?.column === index}
              onClick={() => setSort({ column: index, descending: sort?.column === index ? !sort.descending : false })}
            >
              {header}
              {sort?.column === index ? (sort.descending ? " ↓" : " ↑") : ""}
            </button>
          ),
          cell: (row) => row.cells[index],
        }))}
        density="compact"
        emptyState={
          <DataState
            compact
            state={rows.length ? "no-results" : "observed-zero"}
            title={rows.length ? "No matching records" : "No retained records"}
            description={rows.length ? "Change the search to see retained observations." : empty}
          />
        }
        getRowKey={(row) => row.key}
        rows={tableRows}
        showFieldbar={false}
      />
    </div>
  );
}
