import postgres from "postgres";

import { ROLE_PERMISSIONS } from "../src/config/rbac.ts";
import permissionCatalog from "../contracts/iam-permission-catalog-v1.json" with { type: "json" };

const runtimeUrl = process.env.TEST_DATABASE_RUNTIME_URL?.trim();
const ownerUrl = process.env.TEST_DATABASE_OWNER_URL?.trim();
if (!runtimeUrl || !ownerUrl) throw new Error("TEST_DATABASE_RUNTIME_URL and TEST_DATABASE_OWNER_URL are required.");
for (const value of [runtimeUrl, ownerUrl]) {
  const database = decodeURIComponent(new URL(value).pathname.replace(/^\//u, ""));
  if (!database.toLowerCase().includes("test")) throw new Error(`Refusing parity against non-test database '${database}'.`);
}

const runtime = postgres(runtimeUrl, { max: 2, ssl: false, idle_timeout: 5, connect_timeout: 5 });
const owner = postgres(ownerUrl, { max: 1, ssl: false, idle_timeout: 5, connect_timeout: 5 });
const environments = [
  { organizationId: "org_finco_demo", environmentId: "env_production" },
  { organizationId: "org_finco_demo", environmentId: "env_staging" },
  { organizationId: "org_finco_demo", environmentId: "env_research_lab" },
];

async function targetPermissionSet(user, scope) {
  return runtime.begin(async (tx) => {
    await tx`select set_config('app.tenant_id',${user.tenant_id},true)`;
    await tx`select set_config('app.organization_id',${scope.organizationId},true)`;
    await tx`select set_config('app.environment_id',${scope.environmentId},true)`;
    const rows = await tx`
      select distinct rp.permission_id
      from iam_principals p
      join iam_memberships m on m.tenant_id=p.tenant_id and m.principal_id=p.id
      join iam_membership_scopes ms on ms.tenant_id=m.tenant_id and ms.membership_id=m.id
      join iam_role_assignments a on a.tenant_id=p.tenant_id and a.principal_id=p.id and a.subject_type='PRINCIPAL'
      join iam_roles r on r.tenant_id=a.tenant_id and r.id=a.role_id
      join iam_role_permissions rp on rp.tenant_id=r.tenant_id and rp.role_id=r.id
      where p.tenant_id=${user.tenant_id} and p.compatibility_user_id=${user.id}
        and p.state='ACTIVE' and m.state='ACTIVE' and r.state='ACTIVE'
        and ms.scope_type='ENVIRONMENT' and ms.organization_id=${scope.organizationId}
        and ms.environment_id=${scope.environmentId}
        and a.assignment_type='ACTIVE' and a.scope_type='ENVIRONMENT'
        and a.organization_id=${scope.organizationId} and a.environment_id=${scope.environmentId}
        and a.starts_at<=now() and (a.expires_at is null or a.expires_at>now())
    `;
    return new Set(rows.map((row) => row.permission_id));
  });
}

try {
  const active = await owner`
    select id,tenant_id,organization_id,environment_id,role,source
    from iam_users where active=true order by tenant_id,id
  `;
  let permissionsChecked = 0;
  let scopesChecked = 0;
  const targetAllowDifferences = [];
  const targetDenyDifferences = [];
  for (const user of active) {
    const legacy = new Set(ROLE_PERMISSIONS[user.role] ?? []);
    if (!ROLE_PERMISSIONS[user.role]) throw new Error(`Unknown legacy role '${user.role}' for ${user.id}.`);
    for (const scope of environments) {
      const target = await targetPermissionSet(user, scope);
      for (const { id: permission } of permissionCatalog.permissions) {
        const legacyAllowed = legacy.has(permission);
        const targetAllowed = target.has(permission);
        if (!legacyAllowed && targetAllowed) {
          targetAllowDifferences.push({ principalId: user.id, permission, ...scope });
        }
        if (legacyAllowed && !targetAllowed) {
          targetDenyDifferences.push({ principalId: user.id, permission, ...scope });
        }
        permissionsChecked += 1;
      }
      scopesChecked += 1;
    }
  }
  const result = {
    state: targetAllowDifferences.length || targetDenyDifferences.length ? "FAIL" : "PASS",
    principalsChecked: active.length,
    permissionsChecked,
    scopesChecked,
    targetAllowDifferences,
    targetDenyDifferences,
    unexplainedDifferences: targetAllowDifferences.length + targetDenyDifferences.length,
  };
  console.log(JSON.stringify(result, null, 2));
  if (result.state !== "PASS") process.exitCode = 1;
} finally {
  await Promise.all([runtime.end(), owner.end()]);
}
