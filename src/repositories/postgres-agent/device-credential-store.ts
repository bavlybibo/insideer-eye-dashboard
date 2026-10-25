import type { Sql } from "postgres";
import type { StoredAgentDeviceCredential } from "@/lib/agents/device-identity-core";

export async function findDeviceCredentialByFingerprint(sql: Sql, fingerprintSha256: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_device_credentials where fingerprint_sha256=${fingerprintSha256} limit 1
  `;
  return (rows[0]?.record ?? null) as StoredAgentDeviceCredential | null;
}

export async function updateDeviceCredentialUsage(sql: Sql, credentialId: string) {
  await sql`update agent_device_credentials set last_authenticated_at=now() where id=${credentialId}`;
}
