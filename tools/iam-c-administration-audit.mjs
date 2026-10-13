import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, condition) => checks.push({ name, ok: Boolean(condition) });

const page = read("src/app/(platform)/admin/identity-access/[[...view]]/page.tsx");
const ui = [
  "src/features/iam-admin/iam-admin-workspace.tsx",
  "src/features/iam-admin/iam-admin-shared.tsx",
  "src/features/iam-admin/iam-admin-users-directory.tsx",
  "src/features/iam-admin/iam-admin-user-detail.tsx",
  "src/features/iam-admin/iam-admin-groups-roles.tsx",
  "src/features/iam-admin/iam-admin-assignments-sessions.tsx",
  "src/features/iam-admin/iam-admin-providers-service-accounts.tsx",
  "src/features/iam-admin/iam-admin-audit.tsx",
].map(read).join("\n");
const service = [
  "src/services/iam/iam-admin.service.ts",
  "src/repositories/iam-admin.repository.ts",
  "src/services/iam/iam-admin-snapshot.ts",
  "src/services/iam/iam-admin-external-projection.ts",
].map(read).join("\n");
const client = read("src/services/iam/iam-admin.client.ts");
const policy = read("src/services/iam/iam-admin-policy.ts");
const preview = read("src/app/api/admin/identity-access/assignments/preview/route.ts");
const registry = read("src/config/workspace-registry.ts");
const ownership = read("docs/architecture/IAM_C_ROUTE_SERVICE_OWNERSHIP.md");
const authorization = read("src/services/iam/authorization.service.ts");
const authorizationRepository = read("src/repositories/iam-authorization.repository.ts");
const navigation = read("src/config/navigation.ts");
const commandMenu = read("src/components/shared/command-menu.tsx");

check("IAM-C page is server protected", page.includes('requirePagePermission("access.view")'));
check("IAM-C is canonical navigation", registry.includes('href: "/admin/identity-access"') && registry.includes('permissions: ["access.view"]'));
check("Team and authoritative IAM remain distinct", ownership.includes("`/team` and `/users` remain endpoint-observed") && ownership.includes("authoritative IAM control plane"));
check("Mode truth covers legacy, shadow, and target", service.includes('mode === "TARGET"') && service.includes('mode === "SHADOW"') && service.includes("Target authorization is not enforcing"));
check("IAM data is backend-derived", service.includes("iam_principals") && service.includes("iam_memberships") && service.includes("iam_role_assignments") && service.includes("iam_authorization_decisions"));
check("Secret columns are not selected", !service.includes("token_hash") && !service.includes("secret_hash") && !service.includes("password_hash"));
check("Provider provenance is explicit", service.includes("iam_identity_providers") && ui.includes("Provider, issuer and subject form the authority key"));
check("Externally owned membership is read only", ui.includes("external directory owns membership") && policy.includes('ownership === "LOCAL"'));
check("Corporate password actions are absent", !ui.includes("Reset password") && !ui.includes("Change corporate password") && !ui.includes("Set password"));
check("Break glass is isolated", ui.includes("Break-glass identities") && policy.includes('subjectKind === "BREAK_GLASS"'));
check("Legacy compatibility roles are not assignable", policy.includes("legacyCompatibilityRole") && ui.includes("Migration compatibility · not assignable"));
check("Exact permission IDs only", policy.includes('!value.includes("*")'));
check("Preview is server-authorized", preview.includes('authorizeApi("access.manage"') && preview.includes("previewIamAssignment"));
check("Preview blocks self escalation and scope widening", service.includes("selfEscalation") && service.includes("scopeExpanded") && policy.includes("scopeContained"));
check("Privileged assignment requires independent approval", policy.includes("independentApprovalPresent") && policy.includes("independent approver"));
check("No assignment mutation endpoint exists", !preview.includes("insert into iam_role_assignments") && !preview.includes("update iam_role_assignments"));
check("Session revocation uses existing governed API", client.includes('/api/admin/security/sessions') && ui.includes("Confirm revoke"));
check("Service credential is one-time only", ui.includes("One-time credential") && ui.includes("will not be shown again") && !service.includes("secret_hash"));
check("Authority audit is redacted", ui.includes("Authentication context is redacted") && service.includes("authentication_context_summary"));
check("Optimistic versions remain visible", ui.includes("Version") && service.includes("a.version"));
check("No IAM-C migration or permission expansion", ownership.includes("adds no permission IDs") && ownership.includes("changes no role composition"));
check("Persona navigation uses effective target authority", authorization.includes("resolveEffectivePermissionsForSession") && authorizationRepository.includes("listTargetEffectivePermissions") && navigation.includes("availability.capabilities"));
check("TARGET navigation retains compatibility veto", authorization.includes("legacyPermissions.filter") && authorization.includes("targetPermissions.has"));
check("Command discovery uses effective capabilities", commandMenu.includes("capabilities.has") && !commandMenu.includes("hasPermission(user.role"));

for (const result of checks) console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name}`);
const failed = checks.filter((item) => !item.ok);
console.log(`\nIAM-C Administration Audit: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) process.exit(1);
