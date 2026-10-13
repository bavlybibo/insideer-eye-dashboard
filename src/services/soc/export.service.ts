import "server-only";

import { createHash } from "node:crypto";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import { listHuntingRuns } from "@/services/agent-hunting.service";
import { getSocAuditCenter } from "@/services/soc/audit.service";
import { getSocDetectionQueue } from "@/services/soc/detection.service";
import { getSocFleet } from "@/services/soc/fleet.service";
import { getSocSloSnapshot } from "@/services/soc/slo.service";
import type { EntityScope } from "@/types/tenancy";

export type SocExportResource = "fleet" | "detections" | "audit" | "hunts" | "slo";
export type SocExportFormat = "csv" | "json";

function scalar(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return JSON.stringify(value);
}

function csvEscape(value: unknown) {
  const text = String(scalar(value) ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return [
    headers.map(csvEscape).join(","),
    ...rows.map((row) => headers.map((key) => csvEscape(row[key])).join(",")),
  ].join("\r\n");
}

function flattenRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.slice(0, 5000).map((row) => (
    row && typeof row === "object" ? row as Record<string, unknown> : { value: row }
  ));
  if (value && typeof value === "object") return [value as Record<string, unknown>];
  return [{ value }];
}

async function resourceRows(scope: EntityScope, actorId: string, resource: SocExportResource) {
  if (resource === "fleet") return flattenRows((await getSocFleet(scope)).rows);
  if (resource === "detections") return flattenRows((await getSocDetectionQueue(scope)).alerts);
  if (resource === "audit") return flattenRows((await getSocAuditCenter(scope, { limit: 1000 })).events);
  if (resource === "hunts") return flattenRows(await listHuntingRuns(scope, 1000));
  return flattenRows(await getSocSloSnapshot(scope, 1440));
}

export async function generateSocExport(input: {
  scope: EntityScope;
  actorId: string;
  resource: SocExportResource;
  format: SocExportFormat;
  correlationId: string;
}) {
  const rows = await resourceRows(input.scope, input.actorId, input.resource);
  const body = input.format === "json"
    ? JSON.stringify({ resource: input.resource, generatedAt: new Date().toISOString(), rows }, null, 2)
    : toCsv(rows);
  const digest = createHash("sha256").update(body).digest("hex");
  const generatedAt = new Date().toISOString();
  const id = createAgentControlPlaneId("soc_export");
  const sql = getPostgresClient();
  const receipt = {
    id,
    resource: input.resource,
    format: input.format,
    rowCount: rows.length,
    actorId: input.actorId,
    sha256: digest,
    generatedAt,
  };
  await withRlsScope(sql, input.scope, (tx) => tx`
    insert into soc_export_receipts (
      tenant_id, organization_id, environment_id, id, resource_type, export_format,
      row_count, actor_id, sha256, generated_at, record
    ) values (
      ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
      ${id}, ${input.resource}, ${input.format}, ${rows.length}, ${input.actorId},
      ${digest}, ${generatedAt}, ${tx.json(receipt)}
    )
  `);
  await auditAgentControlPlaneEvent({
    ...input.scope,
    type: "soc.export.generated",
    actorId: input.actorId,
    actorType: "user",
    targetId: input.resource,
    correlationId: input.correlationId,
    outcome: "success",
    details: { format: input.format, rowCount: rows.length, sha256: digest },
  });
  const extension = input.format === "json" ? "json" : "csv";
  return {
    body,
    contentType: input.format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
    filename: `insideer-eye-${input.resource}-${generatedAt.slice(0, 10)}.${extension}`,
    rowCount: rows.length,
    sha256: digest,
  };
}
