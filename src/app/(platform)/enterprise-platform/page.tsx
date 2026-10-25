import { Database, HardDriveDownload, KeyRound, Link2, LockKeyhole, RefreshCcw, Server, ShieldCheck, UsersRound } from "lucide-react";
import { redirect } from "next/navigation";

import { WorkspacePriorityStrip } from "@/components/experience/workspace-polish";
import { PageContainer } from "@/components/layout/page-container";
import { EnterpriseRlsTable } from "@/components/operational/enterprise-rls-table";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { hasPermission } from "@/config/rbac";
import { commandSigningPosture } from "@/lib/agents/command-trust";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getIdentityLinks } from "@/services/identity-link.service";
import { getEnterprisePlatformStatus } from "@/services/platform/enterprise-platform.service";

export default async function EnterprisePlatformPage(){
  const user=await requirePagePermission("organization.platform_health.view");if(!user)redirect("/login");if(!hasPermission(user.role,"organization.platform_health.view"))redirect("/unauthorized");
  const [status,identityLinks]=await Promise.all([getEnterprisePlatformStatus(user),getIdentityLinks(user)]);
  const signing=commandSigningPosture();
  const linkSummary={
    linked:identityLinks.filter((item)=>item.state==="linked").length,
    unlinked:identityLinks.filter((item)=>item.state==="unlinked").length,
    review:identityLinks.filter((item)=>item.state==="review").length,
  };
  const rlsComplete=status.rls.forcedTables===status.rls.totalTables&&status.rls.runtimeRoleEnforced&&status.rls.schedulerRoleRestricted;
  const backupEncrypted=status.backup.receipts>0&&status.backup.encryptedReceipts===status.backup.receipts;
  const cards=[
    {icon:ShieldCheck,label:"Operational RLS",value:rlsComplete?`${status.rls.forcedTables}/${status.rls.totalTables} forced`:"Attention",tone:rlsComplete?"success":"danger",detail:`Every environment-scoped operational table is classified. Runtime is NOBYPASSRLS; the dedicated scheduler may bypass RLS only on minimal routing indexes.`},
    {icon:Server,label:"Deployment topology",value:status.database.displayState,tone:status.database.topology==="single-node"?"info":status.database.externalHaEvidence?"success":"warning",detail:status.database.topology==="single-node"?"Bundled Docker is explicitly single-node. Replica posture never upgrades this label to HA.":`Instances declared: ${status.database.platformInstances} · DB replication observed: ${status.database.dbReplicationObserved?"Yes":"No"}.`},
    {icon:HardDriveDownload,label:"Encrypted backups",value:backupEncrypted?`${status.backup.encryptedReceipts} encrypted`:status.backup.receipts?"Mixed posture":"No receipt",tone:backupEncrypted?"success":"warning",detail:`AES-256-GCM required: ${status.backup.encryptionRequired?"Yes":"No"} · key provider ${status.backup.keyProvider??"not configured"} · key ID ${status.backup.keyId??"not configured"}.`},
    {icon:RefreshCcw,label:"Restore governance",value:`${status.restore.authorizedPromotes} authorized`,tone:status.restore.passedTestRestores&&status.restore.authorizedPromotes?"success":"warning",detail:`${status.restore.passedTestRestores} restore test(s) passed · ${status.restore.pendingAuthorizations} pending dual-control request(s).`},
    {icon:KeyRound,label:"Service accounts",value:`${status.serviceAccounts.active} active`,tone:status.serviceAccounts.credentialsDueWithin14Days?"warning":"info",detail:`${status.serviceAccounts.activeCredentials} active credential(s) · ${status.serviceAccounts.credentialsDueWithin14Days} expire within 14d · maximum rotation policy ${status.serviceAccounts.rotationPolicyDays}d.`},
    {icon:LockKeyhole,label:"Break-glass",value:status.authentication.localBreakGlassEnabled?(status.authentication.breakGlass.governed?"Governed":"Attention"):"Disabled",tone:status.authentication.localBreakGlassEnabled?(status.authentication.breakGlass.governed?"success":"danger"):"info",detail:status.authentication.localBreakGlassEnabled?`${status.authentication.breakGlass.accountCount} account(s) · reason required · max ${status.authentication.breakGlass.maxSessionMinutes} minutes · no remembered local session.`:"Local emergency login is disabled."},
    {icon:Database,label:"At-rest strategy",value:status.atRest.state==="declared_external_control"?"Declared external control":"Not configured",tone:status.atRest.state==="declared_external_control"?"info":"warning",detail:status.atRest.reference??"Configure storage/database encryption evidence. The application does not claim filesystem encryption by itself."},
    {icon:UsersRound,label:"Retention & holds",value:`${status.retention.enabledPolicies} policies`,tone:status.retention.activeLegalHolds?"warning":"info",detail:`${status.retention.activeLegalHolds} active legal hold(s) · destructive retention ${status.retention.destructiveExecutionEnabled?"enabled":"disabled"}. Security audit cannot be in-place deleted by policy.`},
    {icon:Link2,label:"Endpoint identity",value:`${linkSummary.linked} linked`,tone:linkSummary.review?"warning":"success",detail:`${linkSummary.unlinked} unlinked · ${linkSummary.review} review · IAM remains authoritative for directory fields.`},
    {icon:ShieldCheck,label:"Agent command trust",value:signing.configured?"Ed25519 configured":"Development unsigned",tone:signing.configured?"success":"warning",detail:signing.configured?`${signing.keyId??"configured key"} · trust root provisioned out-of-band.`:"Configure the dashboard private key and provision the matching Agent public key before enforcing signed commands."},
  ] as const;
  return (
    <PageContainer className="pb-14">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">Administration · Runtime and governance</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Enterprise Platform</h1>
            <StatusLabel tone={rlsComplete && backupEncrypted ? "success" : "warning"}>{rlsComplete && backupEncrypted ? "Core controls healthy" : "Review required"}</StatusLabel>
          </div>
          <p>
            Review tenant isolation, recovery, authentication, service-account and retention controls from observed evidence. Configuration, observation and proven availability remain separate states.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span><b>{status.tenancy.totalTables}</b> classified tables</span>
          <span><b>{status.rls.forcedTables}/{status.rls.totalTables}</b> environment RLS</span>
          <span><b>{status.auditExport.immutableAttestedReceipts}</b> immutable audit attestations</span>
        </div>
      </header>

      <WorkspacePriorityStrip
        className="mt-4"
        description="Start with controls that can block safe production operation or recovery."
        items={[
          { id: "rls", label: "Tenant isolation", value: rlsComplete ? "Ready" : "Action required", detail: `${status.rls.forcedTables}/${status.rls.totalTables} environment tables forced RLS`, tone: rlsComplete ? "success" : "critical" },
          { id: "backup", label: "Recovery evidence", value: backupEncrypted ? `${status.backup.encryptedReceipts} encrypted` : "Incomplete", detail: `${status.restore.passedTestRestores} restore test(s) passed`, tone: backupEncrypted && status.restore.passedTestRestores ? "success" : "warning" },
          { id: "topology", label: "Runtime topology", value: status.database.displayState, detail: status.database.externalHaEvidence ? "External HA evidence observed" : "Availability evidence is limited", tone: status.database.topology === "single-node" ? "info" : status.database.externalHaEvidence ? "success" : "warning" },
          { id: "command", label: "Agent command trust", value: signing.configured ? "Signed" : "Unsigned", detail: signing.configured ? "Production signing key configured" : "Development compatibility posture", tone: signing.configured ? "success" : "warning" },
        ]}
      />

      <section className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ icon: Icon, label, value, tone, detail }) => (
          <article key={label} className="rounded-2xl border border-border/70 bg-card/62 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.13em] text-muted-foreground">{label}</p>
                <strong className="mt-2 block text-lg">{value}</strong>
              </div>
              <span className="grid size-9 place-items-center rounded-xl border border-primary/15 bg-primary/[.06] text-primary">
                <Icon className="size-4" />
              </span>
            </div>
            <div className="mt-3"><StatusLabel tone={tone}>{tone === "success" ? "Healthy" : tone === "danger" ? "Action required" : tone === "warning" ? "Review" : "Observed"}</StatusLabel></div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">{detail}</p>
          </article>
        ))}
      </section>

      <section className="mt-4 overflow-hidden rounded-2xl border border-border/70 bg-card/58">
        <div className="border-b border-border/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Tenant isolation and database enforcement</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Historical telemetry, Agent control-plane state, SOC history and newer operational domains use the same
                fail-closed environment scope. Global system metadata remains separately classified.
              </p>
            </div>
            <StatusLabel tone={rlsComplete ? "success" : "danger"}>{rlsComplete ? "Complete" : "Gap detected"}</StatusLabel>
          </div>
        </div>
        {status.rls.tables.length ? (
          <EnterpriseRlsTable rows={status.rls.tables} />
        ) : (
          <div className="p-4">
            <DataState state="provider-unavailable" title="RLS classification unavailable" description="Do not interpret missing RLS evidence as zero protected tables." />
          </div>
        )}
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-2">
        <article className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Deployment and recovery evidence</h2>
          <div className="mt-3 space-y-3">
            <DataState
              compact
              state={status.database.topology === "single-node" ? "not-configured" : status.database.externalHaEvidence ? "observed-zero" : "provider-unavailable"}
              title={status.database.topology === "single-node" ? "Single-node deployment" : status.database.externalHaEvidence ? "External HA evidence observed" : "External HA evidence incomplete"}
              description={status.database.topology === "single-node"
                ? "This deployment is intentionally not labeled highly available. Configure an external HA topology before making an HA claim."
                : `Read URL ${status.database.readUrlConfigured ? "configured" : "missing"}; replicas observed ${status.database.replicas.length}; HA reference ${status.database.haReference ? "configured" : "missing"}.`}
            />
            {!status.database.replicas.length ? (
              <DataState compact state="no-data-window" title="No streaming replica evidence" description="No replica is observable from this database connection. This does not upgrade a single-node deployment to HA." />
            ) : null}
            {!status.backup.receipts ? (
              <DataState compact state="no-data-window" title="No encrypted backup receipt" description="Configuration is not recovery evidence. Run an encrypted backup and isolated restore drill." />
            ) : null}
            {!status.auditExport.receipts ? (
              <DataState compact state="no-data-window" title="No tamper-evident audit export" description="Generate an audit hash-chain export; immutability is claimed only when external immutable storage is separately attested." />
            ) : null}
            {!signing.configured ? (
              <DataState compact state="not-configured" title="Production command signing not configured" description="Unsigned command delivery remains a development compatibility posture, not production trust proof." />
            ) : null}
          </div>
        </article>

        <article className="rounded-2xl border border-border/70 bg-card/58 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Identity and governance controls</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div><span className="text-muted-foreground">Sessions</span><strong className="mt-1 block text-base">{status.sessions.active} active</strong><small>{status.sessions.revoked} revoked retained</small></div>
            <div><span className="text-muted-foreground">Audit exports</span><strong className="mt-1 block text-base">{status.auditExport.receipts}</strong><small>{status.auditExport.immutableAttestedReceipts} externally attested</small></div>
            <div><span className="text-muted-foreground">Legal holds</span><strong className="mt-1 block text-base">{status.retention.activeLegalHolds}</strong><small>active and deletion-blocking</small></div>
            <div><span className="text-muted-foreground">SSO</span><strong className="mt-1 block text-base">{status.authentication.oidcConfigured ? "Configured" : "Not configured"}</strong><small>{status.scim.configuredTokens} SCIM token(s)</small></div>
          </div>
        </article>
      </section>
    </PageContainer>
  );
}
