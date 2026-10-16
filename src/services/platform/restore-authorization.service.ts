import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { RestoreAuthorization } from "@/types/enterprise-security";
import type { EntityScope } from "@/types/tenancy";

function map(row: Record<string, unknown>): RestoreAuthorization {
  return {
    id:String(row.id),tenantId:String(row.tenant_id),organizationId:String(row.organization_id),environmentId:String(row.environment_id),
    backupSha256:String(row.backup_sha256),targetDatabase:String(row.target_database),state:row.state as RestoreAuthorization["state"],
    requestedBy:String(row.requested_by),requestReason:String(row.request_reason),requestedAt:String(row.requested_at),
    approvedBy:row.approved_by?String(row.approved_by):undefined,approvalReason:row.approval_reason?String(row.approval_reason):undefined,
    approvedAt:row.approved_at?String(row.approved_at):undefined,expiresAt:String(row.expires_at),usedAt:row.used_at?String(row.used_at):undefined,
  };
}

export async function listRestoreAuthorizations(scope: EntityScope) {
  const sql=getPostgresClient();
  return withRlsScope(sql,scope,async tx=>{
    await tx`update platform_restore_authorizations set state='expired' where state in ('requested','approved') and expires_at<=now()`;
    const rows=await tx<Record<string,unknown>[]>`select * from platform_restore_authorizations order by requested_at desc limit 100`;
    return rows.map(map);
  });
}

export async function requestRestoreAuthorization(scope:EntityScope,input:{backupSha256:string;targetDatabase:"insideer_eye";reason:string;ttlMinutes:number},actorId:string){
  const sql=getPostgresClient(); const now=new Date(); const id=`ra_${crypto.randomUUID()}`; const expiresAt=new Date(now.getTime()+input.ttlMinutes*60_000).toISOString();
  await withRlsScope(sql,scope,async tx=>{
    const backupSha256=input.backupSha256.toLowerCase();
    const known=await tx<{id:string}[]>`
      select id from platform_backup_receipts
      where database_name='insideer_eye' and encrypted=true and ciphertext_sha256=${backupSha256}
      order by verified_at desc limit 1
    `;
    if(!known[0]) throw new Error("Restore authorization requires a verified encrypted backup receipt matching the ciphertext SHA-256.");
    await tx`
      insert into platform_restore_authorizations(id,tenant_id,organization_id,environment_id,backup_sha256,target_database,state,requested_by,request_reason,requested_at,expires_at,record)
      values(${id},${scope.tenantId},${scope.organizationId},${scope.environmentId},${backupSha256},'insideer_eye','requested',${actorId},${input.reason},${now.toISOString()},${expiresAt},${tx.json({id,...scope,backupSha256,targetDatabase:'insideer_eye',state:'requested',requestedBy:actorId,requestReason:input.reason,requestedAt:now.toISOString(),expiresAt,backupReceiptId:known[0].id})})
    `;
  });
  await recordSecurityAuditEvent({...scope,type:"database.restore_authorization_requested",actorId,actorType:"user",targetId:id,correlationId:crypto.randomUUID(),outcome:"pending",details:{backupSha256:input.backupSha256.toLowerCase(),expiresAt}});
  return {id,state:"requested" as const,expiresAt};
}

export async function decideRestoreAuthorization(scope:EntityScope,input:{authorizationId:string;action:"approve"|"reject";reason:string},actorId:string){
  const sql=getPostgresClient(); const now=new Date().toISOString();
  const next=await withRlsScope(sql,scope,async tx=>{
    const rows=await tx<Record<string,unknown>[]>`select * from platform_restore_authorizations where id=${input.authorizationId} for update`;
    const current=rows[0]; if(!current) throw new Error("Restore authorization not found.");
    if(current.state!=="requested") throw new Error("Only a pending restore authorization can be decided.");
    if(String(current.requested_by)===actorId) throw new Error("Restore approval requires a different administrator from the requester.");
    if(new Date(String(current.expires_at)).getTime()<=Date.now()) throw new Error("Restore authorization has expired.");
    const state=input.action==="approve"?"approved":"rejected";
    const record={...(current.record as Record<string,unknown>),state,approvedBy:actorId,approvalReason:input.reason,approvedAt:now};
    await tx`update platform_restore_authorizations set state=${state},approved_by=${actorId},approval_reason=${input.reason},approved_at=${now},record=${tx.json(record)} where id=${input.authorizationId}`;
    return {id:input.authorizationId,state};
  });
  await recordSecurityAuditEvent({...scope,type:`database.restore_authorization_${next.state}`,actorId,actorType:"user",targetId:next.id,correlationId:crypto.randomUUID(),outcome:next.state==="approved"?"success":"failure",details:{reason:input.reason}});
  return next;
}
