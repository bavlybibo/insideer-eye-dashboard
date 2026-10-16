import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { RegistrationAccessRequest, RegistrationRequestStatus } from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";

type RegistrationRequestRow = {
  id: string; tenant_id: string; organization_id: string; environment_id: string; email: string; full_name: string;
  organization: string | null; department: string | null; access_reason: string | null; status: RegistrationRequestStatus;
  request_count: number; created_at: Date; updated_at: Date; last_requested_at: Date; reviewed_at: Date | null;
  reviewed_by: string | null; review_notes: string | null;
};

function toRequest(row: RegistrationRequestRow): RegistrationAccessRequest {
  return {
    id: row.id, tenantId: row.tenant_id, organizationId: row.organization_id, environmentId: row.environment_id,
    email: row.email, fullName: row.full_name, organization: row.organization || undefined,
    department: row.department || undefined, accessReason: row.access_reason || "Legacy request: no access reason was captured.",
    status: row.status, requestCount: row.request_count, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
    lastRequestedAt: row.last_requested_at.toISOString(), reviewedAt: row.reviewed_at?.toISOString(),
    reviewedBy: row.reviewed_by || undefined, reviewNotes: row.review_notes || undefined,
  };
}

const columns = `id,tenant_id,organization_id,environment_id,email,full_name,organization,department,access_reason,status,request_count,created_at,updated_at,last_requested_at,reviewed_at,reviewed_by,review_notes`;

export async function listRegistrationRequestRecords(scope: EntityScope, limit: number) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<RegistrationRequestRow[]>`
      select id,tenant_id,organization_id,environment_id,email,full_name,organization,department,access_reason,status,request_count,
             created_at,updated_at,last_requested_at,reviewed_at,reviewed_by,review_notes
      from registration_requests
      order by case status when 'pending' then 0 when 'reviewed' then 1 when 'rejected' then 2 else 3 end, updated_at desc
      limit ${limit}
    `;
    return rows.map(toRequest);
  });
}

export async function updateRegistrationRequestRecord(input: {
  scope: EntityScope; requestId: string; targetStatus: RegistrationRequestStatus; notes: string; actorId: string;
}) {
  const sql = getPostgresClient();
  return withRlsScope(sql, input.scope, async (tx) => {
    const rows = await tx<RegistrationRequestRow[]>`
      update registration_requests
      set status=${input.targetStatus}, review_notes=${input.notes || null}, reviewed_at=now(), reviewed_by=${input.actorId}, updated_at=now()
      where id=${input.requestId}
      returning id,tenant_id,organization_id,environment_id,email,full_name,organization,department,access_reason,status,request_count,
                created_at,updated_at,last_requested_at,reviewed_at,reviewed_by,review_notes
    `;
    return rows[0] ? toRequest(rows[0]) : null;
  });
}
