import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { AuthSessionRecord } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

export async function listGovernedSessions(scope: EntityScope) {
  const sql=getPostgresClient();
  return withRlsScope(sql,scope,async tx=>{
    const rows=await tx<{id:string;user_id:string;expires_at:string;idle_expires_at:string;last_seen_at:string;authz_version:number;revoked_at:string|null;revoked_by:string|null;revocation_reason:string|null;record:AuthSessionRecord}[]>`
      select id,user_id,expires_at::text,idle_expires_at::text,last_seen_at::text,authz_version,revoked_at::text,revoked_by,revocation_reason,record from auth_sessions order by last_seen_at desc nulls last limit 250
    `;
    return rows.map(row=>({id:row.id,userId:row.user_id,userName:row.record.user?.name??row.user_id,createdAt:row.record.createdAt,lastSeenAt:row.last_seen_at,idleExpiresAt:row.idle_expires_at,expiresAt:row.expires_at,authzVersion:row.authz_version,revokedAt:row.revoked_at,revokedBy:row.revoked_by,revocationReason:row.revocation_reason,rotationReason:row.record.rotationReason}));
  });
}

export async function revokeGovernedSessions(scope:EntityScope,input:{sessionId?:string;userId?:string;reason:string},actorId:string){
  const sql=getPostgresClient(); const now=new Date().toISOString();
  const count=await withRlsScope(sql,scope,async tx=>{
    const rows=input.sessionId
      ? await tx<{id:string;record:AuthSessionRecord}[]>`select id,record from auth_sessions where id=${input.sessionId} and revoked_at is null for update`
      : await tx<{id:string;record:AuthSessionRecord}[]>`select id,record from auth_sessions where user_id=${input.userId ?? ''} and revoked_at is null for update`;
    for(const row of rows){const record={...row.record,revokedAt:now,revokedBy:actorId,revocationReason:input.reason}; await tx`update auth_sessions set revoked_at=${now},revoked_by=${actorId},revocation_reason=${input.reason},record=${tx.json(record)} where id=${row.id}`;}
    return rows.length;
  });
  await recordSecurityAuditEvent({...scope,type:"auth.sessions_revoked",actorId,actorType:"user",targetId:input.sessionId??input.userId,correlationId:crypto.randomUUID(),outcome:"success",details:{reason:input.reason,count}});
  return {revoked:count,revokedAt:now};
}
