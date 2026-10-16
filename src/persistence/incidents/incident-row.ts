import type { InsiderIncident } from "@/types/insider-risk";

export type IncidentRow = {
  id: string;
  tenant_id: string;
  organization_id: string;
  environment_id: string;
  status: InsiderIncident["status"];
  severity: InsiderIncident["severity"];
  related_user_id: string | null;
  related_device_id: string | null;
  truth_state: InsiderIncident["truthState"];
  updated_at: string | Date;
  record: InsiderIncident;
};

export function incidentFromRow(row: IncidentRow): InsiderIncident {
  return {
    ...row.record,
    id: row.id,
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    environmentId: row.environment_id,
    status: row.status,
    severity: row.severity,
    relatedUserId: row.related_user_id ?? undefined,
    relatedDeviceId: row.related_device_id ?? undefined,
    truthState: row.truth_state,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : new Date(row.updated_at).toISOString(),
  };
}

