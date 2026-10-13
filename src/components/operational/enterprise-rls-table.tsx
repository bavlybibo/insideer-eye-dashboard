"use client";

import { DataTable } from "@/components/ui/data-table";

type EnterpriseRlsRow = {
  tablename: string;
  scope_class: string;
  data_class: string;
  rowsecurity: boolean;
  forcerowsecurity: boolean;
  policies: number;
};

export function EnterpriseRlsTable({ rows }: { rows: EnterpriseRlsRow[] }) {
  return (
    <DataTable<EnterpriseRlsRow>
      ariaLabel="Database tenancy classification"
      columns={[
        { key: "table", header: "Table", cell: (row) => <strong>{row.tablename}</strong> },
        { key: "class", header: "Class", cell: (row) => row.scope_class },
        { key: "dataClass", header: "Data class", cell: (row) => row.data_class },
        { key: "rls", header: "RLS", cell: (row) => row.rowsecurity ? "Yes" : "No" },
        { key: "force", header: "FORCE", cell: (row) => row.forcerowsecurity ? "Yes" : "No" },
        { key: "policies", header: "Policies", cell: (row) => row.policies },
      ]}
      density="compact"
      getRowKey={(row) => row.tablename}
      rows={rows}
      showFieldbar={false}
    />
  );
}
