import "server-only";
import { randomUUID } from "node:crypto";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { EntityScope } from "@/types/tenancy";

export function auditScim(scope:EntityScope, tokenId:string, action:string, targetId:string, details:Record<string,unknown>={}){
  return recordSecurityAuditEvent({...scope,type:`iam.scim.${action}`,actorId:`scim:${tokenId}`,actorType:"system",targetId,correlationId:`scim_${randomUUID()}`,outcome:"success",details:{...details,protocol:"SCIM 2.0"}});
}
