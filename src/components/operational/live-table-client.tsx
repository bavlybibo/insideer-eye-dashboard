"use client";

import type { ReactNode } from "react";

import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";

type LiveTableRow = {
  key: string;
  cells: ReactNode[];
};

export function LiveTableClient({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  const tableRows = rows.map((cells, index) => ({ key: `row-${index}`, cells }));

  return (
    <DataTable<LiveTableRow>
      ariaLabel="Provider-observed records"
      columns={headers.map((header, index) => ({
        key: `${header}-${index}`,
        header,
        cell: (row) => row.cells[index],
      }))}
      density="compact"
      emptyState={<DataState compact state="observed-zero" title="0 records" description={empty} />}
      getRowKey={(row) => row.key}
      rows={tableRows}
      showFieldbar={false}
    />
  );
}
