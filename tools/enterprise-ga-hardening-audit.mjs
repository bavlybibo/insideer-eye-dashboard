import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
const exists = async (file) => { try { await access(path.join(root, file)); return true; } catch { return false; } };
const check = (label, condition, detail = "") => {
  if (condition) { passed++; console.log(`PASS  ${label}`); }
  else { failures.push(`${label}${detail ? ` — ${detail}` : ""}`); console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`); }
};

const pkg = JSON.parse(await read("package.json"));
const nextConfig = await read("next.config.ts");
const openapi = await read("openapi/insideer-eye-api.yaml");
const contracts = await read("src/config/api-contracts.ts");
const catalog = await read("src/platform/modules/catalog.ts");
const authTypes = await read("src/types/auth.ts");
const featureFlags = await read("src/types/feature-flags.ts");
const moduleTypes = await read("src/platform/modules/types.ts");
const providerMode = await read("src/services/provider-mode.ts");
const shell = await read("src/services/shell.service.ts");
const settingsApi = await read("src/app/api/settings/route.ts");
const adminHealth = await read("src/app/api/admin/platform-health/route.ts");
const adminOverview = await read("src/app/api/admin/overview/route.ts");
const onboarding = await read("src/app/api/onboarding/route.ts");
const runtimeConfig = await read("src/config/runtime.ts");
const checkConfig = await read("scripts/check-production-config.mjs");
const runner = await read("runtime/scheduled-hunt-runner.mjs");
const schedulerAuth = await read("src/services/platform/scheduler-auth.ts");
const setup = await read("SETUP-LIVE.ps1");
const envExample = await read(".env.example");
const envProduction = await read(".env.production.example");
const apiTypes = await read("src/types/api.ts");
const commonSchema = await read("src/schemas/common.schema.ts");
const response = await read("src/lib/api/response.ts");
const commandMenu = await read("src/components/shared/command-menu-dialog.tsx");
const analytics = await read("src/app/(platform)/analytics/page.tsx");
const serviceAuth = await read("src/lib/api/auth.ts");
const workspaceRegistry = await read("src/config/workspace-registry.ts");
const dockerfile = await read("Dockerfile");
const compose = await read("docker-compose.yml");
const readme = await read("README.md");
const validationDocs = await read("docs/VALIDATION.md");

check("0.63.1 Enterprise GA hardening contract is retained", ["0.63.1-enterprise-ga-hardening", "0.63.3-r1-session-freshness", "0.63.3-r2-multitenant-auth", "0.63.3-r3-support-query-refactor", "0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("hardening audit is wired into source audit", pkg.scripts?.["audit:source"]?.includes("hardening0631:audit"));
check("hardening audit is wired into quality verification", pkg.scripts?.["verify:quality"]?.includes("hardening0631:audit"));

for (const dir of ["src/app/api/ai", "src/app/api/workflows", "src/app/api/jobs", "src/app/api/approvals"]) {
  check(`dormant runtime route removed: ${dir}`, !(await exists(dir)));
}
for (const file of [
  "src/platform/modules/manifests/ai-center.ts",
  "src/platform/modules/manifests/automation-center.ts",
  "src/lib/api/ai-analysis-route.ts",
  "src/types/ai.ts",
  "docs/EXTERNAL_ENGINES.md",
  "docs/AI-SERVICE-INTEGRATION.md",
  "docs/AI_API_CONTRACTS.md",
  "docs/AUTOMATION-ENGINE-INTEGRATION.md",
  "src/styles/v25/ai-workspace.css",
  "src/styles/v25/predictions-workspace.css",
  "src/styles/premium-workspaces.css",
]) check(`dormant artifact removed: ${file}`, !(await exists(file)));

check("module catalog keeps only active extension manifests", catalog.includes("networkCenterManifest") && catalog.includes("rulesPolicyCenterManifest") && !catalog.includes("aiCenterManifest") && !catalog.includes("automationCenterManifest"));
check("generic AI/workflow/job permissions are gone", !/(?:ai\.|workflows\.|jobs\.view|approvals\.(?:view|manage)|predictions\.view)/u.test(authTypes));
check("governed approval request/review permissions are retained", authTypes.includes('"approvals.request"') && authTypes.includes('"approvals.review"'));
check("AI/automation feature flags are gone", !/(?:aiEnabled|automationEnabled|aiAnalysis|aiRecommendations)/u.test(featureFlags));
check("module taxonomy has no generic AI or automation category", !/["'](?:ai|automation)["']/u.test(moduleTypes));

check("OpenAPI has no dormant AI/workflow/job/approval-management route", !/^  \/(?:ai|workflows|jobs|approvals)(?:\/|:)/mu.test(openapi));
check("OpenAPI has no retired public GA-readiness API", !openapi.includes("/ga/readiness"));
check("API contracts have no generic AI/workflow/job route family", !/(?:\/api\/ai|\/api\/workflows|\/api\/jobs|\/api\/approvals)/u.test(contracts));
check("API contracts no longer expose public GA-readiness endpoint", !contracts.includes("/api/ga/readiness"));

check("live Data Fabric page exists", await exists("src/app/(platform)/integrations/page.tsx"));
check("/integrations is not redirected away from its live page", !/source:\s*["']\/integrations["']/u.test(nextConfig));
check("Platform Health is canonical", await exists("src/app/(platform)/platform-health/page.tsx") && workspaceRegistry.includes('href: "/platform-health"'));
check("legacy GA-readiness UI redirects to Platform Health", nextConfig.includes('source: "/ga-readiness"') && nextConfig.includes('destination: "/platform-health"'));
check("retired GA-readiness page is removed", !(await exists("src/app/(platform)/ga-readiness/page.tsx")));
check("retired public GA API is removed", !(await exists("src/app/api/ga")));
check("vulnerability compatibility route lands on Exposure", nextConfig.includes('source: "/vulnerabilities/:path*"') && nextConfig.includes('destination: "/soc/exposure"'));

const activeTopLevel = new Set();
for (const group of ["src/app/(platform)", "src/app/(auth)"]) {
  if (!(await exists(group))) continue;
  for (const entry of await readdir(path.join(root, group), { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("[")) continue;
    if (await exists(path.join(group, entry.name, "page.tsx"))) activeTopLevel.add(`/${entry.name}`);
  }
}
const literalRedirects = [...nextConfig.matchAll(/source:\s*["'](\/[^:"'*{}]+)["']/gu)].map((m) => m[1]);
const shadowed = literalRedirects.filter((route) => activeTopLevel.has(route));
check("legacy redirects do not shadow active top-level pages", shadowed.length === 0, shadowed.join(", "));

check("external provider mode is only disabled/api", providerMode.includes('"disabled" | "api"') && !providerMode.includes('"mock" | "api"'));
check("legacy mock provider value migrates to disabled", providerMode.includes('providerMode === "mock"') && providerMode.includes('return "disabled"'));
check("shell advertises only identity/agent/device core providers", ["identity", "agent", "device"].every((v) => shell.includes(`"${v}"`)) && !/(?:automation|AI provider|network provider)/iu.test(shell));
check("settings API points integration discovery to Data Fabric", settingsApi.includes('workspace: "/integrations"') && !/(?:aiProvider|automationProvider|networkProvider|policyProvider)/u.test(settingsApi));
check("admin Platform Health reports Data Fabric instead of phantom providers", adminHealth.includes('dataFabric: { workspace: "/integrations"') && !/(?:AI provider|automation provider)/iu.test(adminHealth));
check("admin overview reports Data Fabric instead of generic automation", adminOverview.includes("Data Fabric") && !/Automation Service/u.test(adminOverview));
check("onboarding offers Data Fabric rather than phantom automation", onboarding.includes("Data Fabric") && !/Automation provider/u.test(onboarding));

for (const envText of [envExample, envProduction]) {
  check("environment examples omit phantom provider switches", !/(?:INSIDEER_NETWORK_PROVIDER|INSIDEER_AI_PROVIDER|INSIDEER_POLICY_PROVIDER|INSIDEER_AUTOMATION_PROVIDER)/u.test(envText));
  check("environment examples use disabled external-provider defaults", envText.includes('INSIDEER_IDENTITY_PROVIDER="disabled"') && envText.includes('INSIDEER_DEVICE_PROVIDER="disabled"'));
  check("environment examples publish only canonical scheduler token", envText.includes("PLATFORM_SCHEDULER_TOKEN") && !envText.includes("HUNT_SCHEDULER_TOKEN"));
}
check("formal runtime config uses only canonical scheduler token", runtimeConfig.includes("PLATFORM_SCHEDULER_TOKEN") && !runtimeConfig.includes("HUNT_SCHEDULER_TOKEN"));
check("production config validates canonical scheduler token", checkConfig.includes('["PLATFORM_SCHEDULER_TOKEN", "GA_HARNESS_TOKEN"]'));
check("production config warns on legacy hunt token", checkConfig.includes("HUNT_SCHEDULER_TOKEN is deprecated"));
check("scheduler runner keeps explicit upgrade-only fallback", runner.includes("Compatibility only") && runner.includes("PLATFORM_SCHEDULER_TOKEN") && runner.includes("HUNT_SCHEDULER_TOKEN"));
check("scheduler auth keeps compatibility fallback without formalizing it", schedulerAuth.includes("PLATFORM_SCHEDULER_TOKEN") && schedulerAuth.includes("HUNT_SCHEDULER_TOKEN"));
check("new setup emits only canonical scheduler token", setup.includes('"PLATFORM_SCHEDULER_TOKEN=$PlatformSchedulerToken"') && !setup.includes('"HUNT_SCHEDULER_TOKEN=$'));
check("setup migrates historical hunt token only when canonical token is missing", setup.includes("$LegacySchedulerToken = Get-EnvironmentValue $RuntimeEnvironment 'HUNT_SCHEDULER_TOKEN'") && setup.includes("PLATFORM_SCHEDULER_TOKEN"));
check("setup migrates historical mock identity/device mode to disabled", setup.includes("foreach ($providerName in @('INSIDEER_IDENTITY_PROVIDER','INSIDEER_DEVICE_PROVIDER'))") && setup.includes("Set-EnvironmentValue $RuntimeEnvironment $providerName 'disabled'"));

check("API error taxonomy no longer exposes AUTOMATION_BLOCKED", !apiTypes.includes("AUTOMATION_BLOCKED") && !commonSchema.includes("AUTOMATION_BLOCKED") && !openapi.includes("AUTOMATION_BLOCKED"));
check("API metadata has one canonical timestamp", !apiTypes.includes("generatedAt") && !commonSchema.includes("generatedAt") && !response.includes("generatedAt"));
check("command search placeholder no longer advertises AI", !/\bAI\b/u.test(commandMenu));
check("service accounts use platform-service identity label", serviceAuth.includes('department: "Platform Services"'));
check("analytics states deterministic analysis boundary", analytics.includes("Deterministic analysis only"));

check("Docker image version is current", dockerfile.includes(pkg.version));
check("Compose image version is current", compose.includes(pkg.version));
check("README identifies current integrated release", readme.includes(pkg.version));
check("validation docs distinguish source from deployment evidence", validationDocs.includes("source audits") && validationDocs.includes("deployment machine"));
check("canonical API lifecycle document exists", await exists("docs/API-LIFECYCLE.md"));
check("obsolete release-specific API lifecycle document is removed", !(await exists("docs/API-LIFECYCLE-0.56.1.md")));

if (!(await exists("package-lock.json"))) console.log("WARN  package-lock.json is absent; dependency reproducibility remains a deployment-machine gate.");
if (failures.length) {
  console.error(`\nEnterprise GA hardening audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} Enterprise GA hardening 0.63.1 checks passed.`);
