import type { Sql } from "postgres";

import type { AgentAuthorityReceiptRecord } from "@/types/agent-control-plane";

export async function insertAuthorityReceipt(
  sql: Sql,
  receipt: AgentAuthorityReceiptRecord,
) {
  await sql`
    insert into agent_authority_receipts (
      id,tenant_id,organization_id,environment_id,agent_id,receipt_type,protocol,subject_id,
      correlation_id,authority_version,authority_bundle_sha256,payload_sha256,audience_device_id,
      issued_at,expires_at,record
    ) values (
      ${receipt.id},${receipt.tenantId},${receipt.organizationId},${receipt.environmentId},
      ${receipt.agentId},${receipt.receiptType},${receipt.protocol},${receipt.subjectId},
      ${receipt.correlationId ?? null},${receipt.authorityVersion},${receipt.authorityBundleSha256},
      ${receipt.payloadSha256 ?? null},${receipt.audienceDeviceId},${receipt.issuedAt},
      ${receipt.expiresAt},${sql.json(JSON.parse(JSON.stringify(receipt.record)))}
    )
    on conflict (tenant_id,id) do nothing
  `;
  return receipt;
}
