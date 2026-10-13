import "server-only";

import type { Sql } from "postgres";
import type { EntityScope } from "@/types/tenancy";

export async function withRlsScope<T>(sql: Sql, scope: EntityScope, work: (tx: Sql) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${scope.tenantId}, true)`;
    await tx`select set_config('app.organization_id', ${scope.organizationId}, true)`;
    await tx`select set_config('app.environment_id', ${scope.environmentId}, true)`;
    return work(tx);
  }) as Promise<T>;
}

async function withExactLookup<T>(sql: Sql, setting: string, value: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx.unsafe("select set_config($1, $2, true)", [setting, value]);
    return work(tx);
  }) as Promise<T>;
}

export async function withSessionTokenRls<T>(sql: Sql, tokenHash: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.session_token_hash", tokenHash, work);
}

export async function withOidcStateRls<T>(sql: Sql, stateHash: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.oidc_state_hash", stateHash, work);
}

export async function withAgentEnrollmentRls<T>(sql: Sql, enrollmentId: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.agent_enrollment_id", enrollmentId, work);
}

export async function withAgentKeyRls<T>(sql: Sql, keyId: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.agent_key_id", keyId, work);
}

export async function withAgentCredentialRls<T>(sql: Sql, credentialId: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.agent_credential_id", credentialId, work);
}

export async function withAgentIdentityRls<T>(sql: Sql, agentId: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.agent_id", agentId, work);
}

export async function withServiceAccountKeyRls<T>(sql: Sql, keyId: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.service_account_key_id", keyId, work);
}

export async function withAgentDeviceFingerprintRls<T>(sql: Sql, fingerprint: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.agent_device_fingerprint", fingerprint, work);
}

export async function withAgentDeviceCredentialRls<T>(sql: Sql, credentialId: string, work: (tx: Sql) => Promise<T>): Promise<T> {
  return withExactLookup(sql, "app.agent_device_credential_id", credentialId, work);
}
