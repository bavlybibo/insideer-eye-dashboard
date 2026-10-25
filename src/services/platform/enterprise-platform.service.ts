import "server-only";

import { localBreakGlassEnabled, oidcEnabled, oidcProviderLabel } from "@/lib/auth/oidc";
import { countLocalBreakGlassAccounts } from "@/lib/auth/provider";
import { findTenantAuthContextByScope } from "@/lib/auth/tenant-context";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { getRuntimeReadinessEvidence } from "@/platform/runtime/readiness";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";

type ReplicaRow={application_name:string;state:string;sync_state:string;write_lag:string|null;flush_lag:string|null;replay_lag:string|null};
type RlsRow={tablename:string;scope_class:string;data_class:string;rowsecurity:boolean;forcerowsecurity:boolean;policies:number};

function int(value:string|undefined,fallback:number){const n=Number(value);return Number.isInteger(n)?n:fallback;}

export async function getEnterprisePlatformStatus(scope:EntityScope){
  const sql=getPostgresClient();
  const [databaseRows,replicas,rls,classification,backups,restores,runtimeRoles,scopeData]=await Promise.all([
    sql<{version:string;in_recovery:boolean}[]>`select current_setting('server_version') version,pg_is_in_recovery() in_recovery`,
    sql<ReplicaRow[]>`select application_name,state,sync_state,write_lag::text,flush_lag::text,replay_lag::text from pg_stat_replication order by application_name`,
    sql<RlsRow[]>`select c.relname tablename,pc.scope_class,pc.data_class,c.relrowsecurity rowsecurity,c.relforcerowsecurity forcerowsecurity,(select count(*)::int from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname) policies from platform_table_classification pc join pg_class c on c.relname=pc.table_name join pg_namespace n on n.oid=c.relnamespace and n.nspname=current_schema() where pc.scope_class in ('tenant','organization','environment') order by pc.scope_class,pc.data_class,c.relname`,
    sql<{scope_class:string;count:number}[]>`select scope_class,count(*)::int count from platform_table_classification group by scope_class order by scope_class`,
    sql<{count:number;encrypted_count:number;immutable_count:number;last_backup:string|null}[]>`select count(*)::int count,count(*) filter(where encrypted)::int encrypted_count,count(*) filter(where immutable_attested_at is not null)::int immutable_count,max(verified_at)::text last_backup from platform_backup_receipts`,
    sql<{count:number;last_restore:string|null;test_count:number;authorized_promotes:number}[]>`select count(*)::int count,max(created_at)::text last_restore,count(*) filter(where mode='test' and outcome='passed')::int test_count,count(*) filter(where mode='promote' and outcome='passed' and authorization_id is not null)::int authorized_promotes from platform_restore_receipts`,
    sql<{runtime_super:boolean;runtime_bypass:boolean;scheduler_exists:boolean;scheduler_super:boolean;scheduler_bypass:boolean}[]>`
      select
        (select rolsuper from pg_roles where rolname=current_user) runtime_super,
        (select rolbypassrls from pg_roles where rolname=current_user) runtime_bypass,
        exists(select 1 from pg_roles where rolname='insideer_scheduler') scheduler_exists,
        coalesce((select rolsuper from pg_roles where rolname='insideer_scheduler'),false) scheduler_super,
        coalesce((select rolbypassrls from pg_roles where rolname='insideer_scheduler'),false) scheduler_bypass
    `,
    withRlsScope(sql,scope,async tx=>{
      const [users,groups,serviceAccounts,credentials,retention,holds,restoreAuth,auditExports,sessions]=await Promise.all([
        tx<{count:number}[]>`select count(*)::int count from iam_users`,tx<{count:number}[]>`select count(*)::int count from iam_groups`,
        tx<{count:number}[]>`select count(*)::int count from api_service_accounts where state='active'`,
        tx<{active:number;due:number}[]>`select count(*) filter(where revoked_at is null and expires_at>now())::int active,count(*) filter(where revoked_at is null and expires_at>now() and expires_at<now()+interval '14 days')::int due from api_service_account_credentials`,
        tx<{count:number}[]>`select count(*)::int count from data_retention_policies where state='enabled'`,
        tx<{count:number}[]>`select count(*)::int count from legal_holds where state='active' and (expires_at is null or expires_at>now())`,
        tx<{pending:number;approved:number}[]>`select count(*) filter(where state='requested' and expires_at>now())::int pending,count(*) filter(where state='approved' and expires_at>now())::int approved from platform_restore_authorizations`,
        tx<{count:number;attested:number}[]>`select count(*)::int count,count(*) filter(where immutable_storage_attested)::int attested from audit_export_receipts`,
        tx<{active:number;revoked:number}[]>`select count(*) filter(where revoked_at is null and expires_at>now() and idle_expires_at>now())::int active,count(*) filter(where revoked_at is not null)::int revoked from auth_sessions`,
      ]);
      return{users:users[0]?.count??0,groups:groups[0]?.count??0,serviceAccounts:serviceAccounts[0]?.count??0,activeServiceCredentials:credentials[0]?.active??0,serviceCredentialsDue:credentials[0]?.due??0,retentionPolicies:retention[0]?.count??0,activeLegalHolds:holds[0]?.count??0,pendingRestoreAuthorizations:restoreAuth[0]?.pending??0,approvedRestoreAuthorizations:restoreAuth[0]?.approved??0,auditExports:auditExports[0]?.count??0,attestedAuditExports:auditExports[0]?.attested??0,activeSessions:sessions[0]?.active??0,revokedSessions:sessions[0]?.revoked??0};
    }),
  ]);
  let scimTokens=0;try{const parsed=JSON.parse(process.env.SCIM_TOKENS_JSON||"[]");scimTokens=Array.isArray(parsed)?parsed.filter((v:any)=>v?.enabled!==false).length:0;}catch{}
  const role=runtimeRoles[0];
  let schedulerUnexpectedPrivileges=false;
  let schedulerRoutingPrivileges=false;
  if(role?.scheduler_exists){
    const [schedulerAccess]=await sql<{unexpected:boolean;routing:boolean}[]>`
      select
        has_table_privilege('insideer_scheduler','telemetry_events','select')
          or has_table_privilege('insideer_scheduler','security_audit_events','select')
          or has_table_privilege('insideer_scheduler','auth_sessions','select') unexpected,
        has_table_privilege('insideer_scheduler','detection_rule_schedule_index','select,update')
          and has_table_privilege('insideer_scheduler','remediation_provider_queue_index','select,update')
          and has_table_privilege('insideer_scheduler','integration_schedule_index','select,update')
          and has_table_privilege('insideer_scheduler','hunting_schedule_index','select,update')
          and has_table_privilege('insideer_scheduler','telemetry_processing_recovery_index','select,update') routing
    `;
    schedulerUnexpectedPrivileges=Boolean(schedulerAccess?.unexpected);
    schedulerRoutingPrivileges=Boolean(schedulerAccess?.routing);
  }
  const runtimeEvidence=await getRuntimeReadinessEvidence({recordHeartbeat:true});const topology=runtimeEvidence.ha.topology;const readUrlConfigured=runtimeEvidence.replica.configured;const instances=runtimeEvidence.instances.observed;const haReference=runtimeEvidence.ha.reference;const synchronousReplicas=replicas.filter(r=>r.sync_state==="sync").length;const dbReplicationObserved=replicas.length>0||runtimeEvidence.replica.inRecovery===true;const externalHaEvidence=topology==="external-ha"&&runtimeEvidence.ha.ready&&instances>=2&&dbReplicationObserved&&Boolean(haReference);
  const forcedTables=rls.filter(r=>r.rowsecurity&&r.forcerowsecurity&&r.policies>0).length;
  const tenantAuth=findTenantAuthContextByScope(scope);
  const tenantOidcConfigured=tenantAuth?oidcEnabled(tenantAuth):false;
  const tenantBreakGlassEnabled=tenantAuth?localBreakGlassEnabled(tenantAuth):false;
  return{
    version:"0.63.3-r13.5-product-language-states",
    authentication:{oidcConfigured:tenantOidcConfigured,providerLabel:tenantAuth?oidcProviderLabel(tenantAuth):"Unmapped tenant",localBreakGlassEnabled:tenantBreakGlassEnabled,breakGlass:{accountCount:tenantAuth?countLocalBreakGlassAccounts(tenantAuth):0,reasonRequired:process.env.BREAK_GLASS_REQUIRE_REASON==="true",maxSessionMinutes:int(process.env.BREAK_GLASS_MAX_SESSION_MINUTES,30),governed:!tenantBreakGlassEnabled||(process.env.BREAK_GLASS_REQUIRE_REASON==="true"&&int(process.env.BREAK_GLASS_MAX_SESSION_MINUTES,30)<=60)}},
    scim:{configuredTokens:scimTokens,basePath:"/scim/v2"},directory:{users:scopeData.users,groups:scopeData.groups},
    tenancy:{classification,totalTables:classification.reduce((a,r)=>a+r.count,0),scopedTables:rls.length},
    rls:{tables:rls,forcedTables,totalTables:rls.length,runtimeRoleEnforced:Boolean(role&&!role.runtime_super&&!role.runtime_bypass),schedulerRoleRestricted:Boolean(role?.scheduler_exists&&!role.scheduler_super&&role.scheduler_bypass&&schedulerRoutingPrivileges&&!schedulerUnexpectedPrivileges)},
    database:{postgresVersion:runtimeEvidence.database.version??databaseRows[0]?.version??"unknown",inRecovery:Boolean(databaseRows[0]?.in_recovery),replicas,synchronousReplicas,readUrlConfigured,topology,platformInstances:instances,expectedPlatformInstances:runtimeEvidence.instances.expected,haReference,dbReplicationObserved,externalHaEvidence,runtimeEvidence,displayState:topology==="single-node"?"Single-node":externalHaEvidence?"External HA evidence observed":"External HA incomplete"},
    atRest:{provider:process.env.DATA_AT_REST_PROVIDER?.trim()||null,reference:process.env.DATA_AT_REST_REFERENCE?.trim()||null,state:process.env.DATA_AT_REST_PROVIDER?.trim()?"declared_external_control":"not_configured"},
    backup:{receipts:backups[0]?.count??0,encryptedReceipts:backups[0]?.encrypted_count??0,immutableReceipts:backups[0]?.immutable_count??0,lastBackupAt:backups[0]?.last_backup??null,encryptionRequired:process.env.BACKUP_ENCRYPTION_REQUIRED==="true",keyProvider:process.env.BACKUP_KEY_PROVIDER?.trim()||null,keyId:process.env.BACKUP_KMS_KEY_ID?.trim()||null,immutableTargetConfigured:Boolean(process.env.BACKUP_IMMUTABLE_TARGET_URI?.trim())},
    restore:{receipts:restores[0]?.count??0,passedTestRestores:restores[0]?.test_count??0,authorizedPromotes:restores[0]?.authorized_promotes??0,lastRestoreAt:restores[0]?.last_restore??null,pendingAuthorizations:scopeData.pendingRestoreAuthorizations,approvedAuthorizations:scopeData.approvedRestoreAuthorizations},
    sessions:{active:scopeData.activeSessions,revoked:scopeData.revokedSessions},
    serviceAccounts:{active:scopeData.serviceAccounts,activeCredentials:scopeData.activeServiceCredentials,credentialsDueWithin14Days:scopeData.serviceCredentialsDue,rotationPolicyDays:int(process.env.SECRET_ROTATION_POLICY_DAYS,90)},
    retention:{enabledPolicies:scopeData.retentionPolicies,activeLegalHolds:scopeData.activeLegalHolds,destructiveExecutionEnabled:process.env.RETENTION_DESTRUCTIVE_EXECUTION_ENABLED==="true"},
    auditExport:{receipts:scopeData.auditExports,immutableAttestedReceipts:scopeData.attestedAuditExports,targetConfigured:Boolean(process.env.AUDIT_IMMUTABLE_TARGET_URI?.trim()),providerCredentialConfigured:Boolean(process.env.AUDIT_IMMUTABLE_EXPORT_TOKEN?.trim())},
  };
}
