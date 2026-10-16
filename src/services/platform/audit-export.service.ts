import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import { providerRequest } from "@/services/provider-http";
import type { SecurityAuditEvent } from "@/types/insider-risk";
import type { EntityScope } from "@/types/tenancy";

const immutableReceiptSchema=z.object({stored:z.literal(true),immutable:z.literal(true),objectUri:z.string().url(),receiptId:z.string().min(1).max(500),retentionUntil:z.string().datetime().optional(),storageClass:z.string().max(200).optional()}).strict();
function sha(value:string|Buffer){return createHash("sha256").update(value).digest("hex");}
function canonical(value:unknown):string{if(value===null||typeof value!=="object")return JSON.stringify(value);if(Array.isArray(value))return`[${value.map(canonical).join(",")}]`;const object=value as Record<string,unknown>;return`{${Object.keys(object).sort().map(key=>`${JSON.stringify(key)}:${canonical(object[key])}`).join(",")}}`;}

async function deliverImmutable(bundle:unknown,manifestSha256:string,chainRootSha256:string){
  const target=process.env.AUDIT_IMMUTABLE_TARGET_URI?.trim(); if(!target)return null;
  const token=process.env.AUDIT_IMMUTABLE_EXPORT_TOKEN?.trim(); if(!token)throw new Error("AUDIT_IMMUTABLE_EXPORT_TOKEN is required when immutable audit export is configured.");
  return providerRequest({provider:"audit-immutable-storage",url:target,method:"POST",token,body:{format:"insideer-audit-hash-chain-v1",manifestSha256,chainRootSha256,bundle},timeoutMs:15_000,retries:1,maximumResponseBytes:256*1024,schema:immutableReceiptSchema});
}

export async function exportAuditEvidence(scope:EntityScope,input:{fromAt?:string;toAt?:string;limit?:number},actorId:string){
  const sql=getPostgresClient();const limit=Math.max(1,Math.min(input.limit??10_000,10_000));
  const built=await withRlsScope(sql,scope,async tx=>{
    const rows=await tx<{record:SecurityAuditEvent}[]>`select record from security_audit_events where (${input.fromAt??null}::timestamptz is null or occurred_at>=${input.fromAt??null}::timestamptz) and (${input.toAt??null}::timestamptz is null or occurred_at<=${input.toAt??null}::timestamptz) order by occurred_at asc,id asc limit ${limit}`;
    let previous="0".repeat(64);const events=rows.map(({record})=>{const eventHash=sha(canonical(record));const chainHash=sha(`${previous}:${eventHash}`);previous=chainHash;return{event:record,eventSha256:eventHash,chainSha256:chainHash};});
    const generatedAt=new Date().toISOString();const manifest={format:"insideer-audit-hash-chain-v1",...scope,generatedAt,fromAt:input.fromAt??null,toAt:input.toAt??null,eventCount:events.length,chainRootSha256:previous};const manifestSha256=sha(canonical(manifest));return{events,manifest:{...manifest,manifestSha256}};
  });
  const external=await deliverImmutable(built,built.manifest.manifestSha256,built.manifest.chainRootSha256);
  const receiptId=`aex_${crypto.randomUUID()}`;const targetUri=external?.objectUri??null;const attested=Boolean(external);const storageAttestation=external?canonical({providerReceiptId:external.receiptId,objectUri:external.objectUri,retentionUntil:external.retentionUntil??null,storageClass:external.storageClass??null}):null;
  await withRlsScope(sql,scope,tx=>tx`insert into audit_export_receipts(id,tenant_id,organization_id,environment_id,from_at,to_at,event_count,chain_root_sha256,manifest_sha256,export_format,target_uri,immutable_storage_attested,storage_attestation,generated_by,generated_at,record) values(${receiptId},${scope.tenantId},${scope.organizationId},${scope.environmentId},${input.fromAt??null},${input.toAt??null},${built.events.length},${built.manifest.chainRootSha256},${built.manifest.manifestSha256},'hash_chain_json_v1',${targetUri},${attested},${storageAttestation},${actorId},${built.manifest.generatedAt},${tx.json({receiptId,manifestSha256:built.manifest.manifestSha256,chainRootSha256:built.manifest.chainRootSha256,targetUri,immutableStorageAttested:attested,externalReceiptId:external?.receiptId??null})})`);
  await recordSecurityAuditEvent({...scope,type:"audit.evidence_exported",actorId,actorType:"user",targetId:receiptId,correlationId:crypto.randomUUID(),outcome:"success",details:{eventCount:built.events.length,manifestSha256:built.manifest.manifestSha256,immutableStorageAttested:attested,externalReceiptId:external?.receiptId??null}});
  return{receiptId,manifest:{...built.manifest,targetUri,immutableStorageAttested:attested,storageAttestation},events:built.events};
}
