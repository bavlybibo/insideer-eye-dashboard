import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { remediationId, recordRemediationActivity } from "@/services/remediation/shared";
import type { PatchCatalogItem } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

export type PatchCatalogImport = Omit<PatchCatalogItem, keyof EntityScope | "id" | "importedBy" | "importedAt" | "updatedAt">;

export async function importPatchCatalogItem(scope: EntityScope, actorId: string, input: PatchCatalogImport) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const now = new Date().toISOString();
    const existing = await tx<{ id: string; record: PatchCatalogItem }[]>`
      select id, record from remediation_patch_catalog
      where provider=${input.provider} and provider_patch_id=${input.providerPatchId}
      limit 1
    `;
    const item: PatchCatalogItem = {
      ...scope,
      ...input,
      id: existing[0]?.id ?? remediationId("patch"),
      importedBy: existing[0]?.record.importedBy ?? actorId,
      importedAt: existing[0]?.record.importedAt ?? now,
      updatedAt: now,
    };
    await tx`
      insert into remediation_patch_catalog (
        id, tenant_id, organization_id, environment_id, source, provider, provider_patch_id,
        product_id, product_name, target_version, severity, state, release_at, known_exploited,
        imported_by, imported_at, updated_at, record
      ) values (
        ${item.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${item.source},
        ${item.provider}, ${item.providerPatchId}, ${item.productId}, ${item.productName}, ${item.targetVersion},
        ${item.severity}, ${item.state}, ${item.releaseAt}, ${item.knownExploited}, ${item.importedBy},
        ${item.importedAt}, ${item.updatedAt}, ${tx.json(item)}
      )
      on conflict (tenant_id, organization_id, environment_id, provider, provider_patch_id) do update set
        source=excluded.source, product_id=excluded.product_id, product_name=excluded.product_name,
        target_version=excluded.target_version, severity=excluded.severity, state=excluded.state,
        release_at=excluded.release_at, known_exploited=excluded.known_exploited,
        updated_at=excluded.updated_at, record=excluded.record
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "patch",
      resourceId: item.id,
      eventType: existing.length ? "patch.catalog.updated" : "patch.catalog.imported",
      actorId,
      what: `${item.productName} ${item.targetVersion} catalog metadata accepted.`,
      why: item.trust.trustDetail,
      evidence: { provider: item.provider, providerPatchId: item.providerPatchId, sourceVerified: item.trust.sourceVerified, sha256: item.trust.sha256 ?? null },
    });
    return item;
  });
}

export async function getPatchCatalog(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: PatchCatalogItem }[]>`
      select record from remediation_patch_catalog
      order by release_at desc, product_name asc
      limit 500
    `;
    return rows.map((row) => row.record);
  });
}
