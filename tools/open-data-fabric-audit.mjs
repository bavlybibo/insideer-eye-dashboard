import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd(); const failures = []; let passed = 0;
const read = (file) => readFile(path.join(root, file), "utf8");
const check = (label, condition) => { if (condition) { passed += 1; console.log(`PASS  ${label}`); } else { failures.push(label); console.log(`FAIL  ${label}`); } };

const pkg = JSON.parse(await read("package.json"));
const migration = await read("database/migrations/019_open_data_fabric_integrations.sql");
const types = await read("src/types/data-fabric.ts");
const schemas = await read("src/schemas/data-fabric.schema.ts");
const catalog = await read("src/services/data-fabric/catalog.ts");
const normalization = await read("src/services/data-fabric/normalization.ts");
const secrets = await read("src/services/data-fabric/secrets.ts");
const connectors = await read("src/services/data-fabric/connectors.ts");
const inbound = await read("src/services/data-fabric/inbound-auth.ts");
const ingestion = await read("src/services/data-fabric/ingestion.ts");
const adapters = await read("src/services/data-fabric/source-adapters.ts");
const sync = await read("src/services/data-fabric/sync.ts");
const egress = await read("src/services/data-fabric/egress.ts");
const observability = await read("src/services/data-fabric/observability.ts");
const hunting = await read("src/services/agent-hunting.service.ts");
const page = await read("src/app/(platform)/integrations/page.tsx");
const ui = await read("src/features/integrations/integration-workspace.tsx");
const workspaceRegistry = await read("src/config/workspace-registry.ts");
const apiContracts = await read("src/config/api-contracts.ts");
const webhookRoute = await read("src/app/api/integrations/webhook/[connectorId]/route.ts");
const integrationRoute = await read("src/app/api/integrations/route.ts");
const actionsRoute = await read("src/app/api/integrations/[connectorId]/actions/route.ts");
const exportRoute = await read("src/app/api/integrations/export/route.ts");
const deliveryRoute = await read("src/app/api/integrations/[connectorId]/deliveries/route.ts");
const schedulerRoute = await read("src/app/api/internal/integrations/scheduled/run/route.ts");
const runner = await read("runtime/scheduled-hunt-runner.mjs");
const openapi = await read("openapi/insideer-eye-api.yaml");
const providerHttp = await read("src/services/provider-http.ts");
const docs = await read("docs/OPEN-DATA-FABRIC.md");

check("0.62 Open Data Fabric contract is retained", ["0.62.0-open-data-fabric-integrations", "0.63.0-enterprise-security-closure", "0.63.1-enterprise-ga-hardening", "0.63.2-agent-0191-dashboard-integration", "0.63.3-r1-session-freshness", "0.63.3-r2-multitenant-auth", "0.63.3-r3-support-query-refactor", "0.63.3-r4-support-realtime", "0.63.3-r5-remote-support-state-machine", "0.63.3-r6-remote-rbac-step-up", "0.63.3-r8-dashboard-architecture-cleanup", "0.63.3-r10-reproducible-builds", "0.63.3-r11-persistence-normalization", "0.63.3-r12-production-runtime-closure", "0.63.3-r13.1-shell-navigation", "0.63.3-r13.5-product-language-states"].includes(pkg.version));
check("quality chain includes fabric062 audit", pkg.scripts?.["verify:quality"]?.includes("fabric062:audit"));
check("migration 019 is additive", !/drop\s+(table|column|schema)|truncate\s+/i.test(migration));
for (const table of ["integration_connectors","integration_events","integration_activity","integration_deliveries","integration_schedule_index"]) check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
check("content tables use FORCE RLS", migration.includes("ENABLE ROW LEVEL SECURITY") && migration.includes("FORCE ROW LEVEL SECURITY") && migration.includes("insideer_scope_matches"));
const schedule = migration.slice(migration.indexOf("create table if not exists integration_schedule_index"), migration.indexOf("create index if not exists integration_schedule_due_idx"));
check("schedule discovery index is intentionally minimal", !/base_url|secret_ref|token_sha256|mapping_profile|payload|record jsonb/i.test(schedule));
check("event de-duplication is scoped by source event ID", migration.includes("unique (tenant_id, organization_id, environment_id, connector_id, source_event_id)"));
check("connector secrets are references or digests", migration.includes("secret_ref text") && migration.includes("token_sha256 text") && !migration.includes("secret_value"));

for (const kind of ["entra","microsoft_365","okta","google_workspace","dns","firewall","proxy","syslog","webhook","servicenow","jira","siem_export","vulnerability"]) check(`catalog exposes ${kind}`, catalog.includes(`kind: "${kind}"`));
for (const [kind, uid] of [["authentication",3002],["account_change",3001],["network_activity",4001],["dns_activity",4003],["api_activity",6003],["vulnerability_finding",2002],["detection_finding",2004],["incident_finding",2005]]) check(`OCSF mapping includes ${kind} ${uid}`, catalog.includes(`${kind}: { classUid: ${uid}`));
check("OCSF mapping version is explicit", catalog.includes("OCSF_MAPPING_VERSION") && normalization.includes("mappingVersion: OCSF_MAPPING_VERSION"));
check("canonical event keeps source provenance", types.includes("sourcePayloadSha256") && types.includes("sourceProduct") && types.includes("mappingProfile"));
check("raw payload default is hash-only", connectors.includes('rawRetention: input.rawRetention ?? "hash_only"') && normalization.includes("payloadSha256"));
check("selected fields filter credential-like keys", normalization.includes("password|secret|token|authorization|cookie|session|credential|api.?key") && normalization.includes("slice(0, 32)"));
check("inbound batch is bounded", schemas.includes("max(500)") && ingestion.includes("inputs.length > 500"));

check("webhook tokens are SHA-256 digests", secrets.includes('createHash("sha256")') && connectors.includes("tokenSha256"));
check("connector token verification is timing-safe", secrets.includes("timingSafeEqual") && inbound.includes("compareTokenDigest"));
check("inbound connector requires explicit tenant/org/environment scope", inbound.includes('"x-tenant-id"') && inbound.includes('"x-organization-id"') && inbound.includes('"x-environment-id"'));
check("inbound route uses dedicated connector authentication", webhookRoute.includes("authenticateIntegrationConnector") && !webhookRoute.includes("authorizeApi("));
check("inbound route never stores the presented token", !webhookRoute.includes("tokenSha256") && !ingestion.includes("authorization"));

check("Entra polling uses Microsoft Graph audit APIs", adapters.includes("auditLogs/signIns") && adapters.includes("auditLogs/directoryAudits"));
check("Microsoft 365 polling supports incidents and alerts", adapters.includes("security/incidents") && adapters.includes("security/alerts_v2"));
check("Okta polling uses System Log API", adapters.includes("/api/v1/logs") && adapters.includes("SSWS"));
check("Google Workspace polling uses Admin Reports activities", adapters.includes("activity/users/all/applications"));
check("provider HTTP production path is HTTPS/allow-list guarded", providerHttp.includes("INSIDEER_PROVIDER_ALLOWED_HOSTS") && providerHttp.includes('url.protocol !== "https:"'));
check("connector polling is bounded", /\$top=100/.test(adapters) && adapters.includes('limit", "100"') && (adapters.includes("maxResults=100") || adapters.includes('maxResults: "100"')));

check("scheduler claims due connectors with SKIP LOCKED", sync.includes("for update skip locked"));
check("scheduler leases are expiring", (sync.includes("const LEASE_SECONDS = 5 * 60") || sync.includes("5 * 60_000")) && sync.includes("lease_until"));
check("scheduler re-enters exact RLS scope before connector content", sync.includes("tenantId: lease.tenantId") && ingestion.includes("withRlsScope"));
check("connector schedule updates do not clear a live lease", !connectors.includes("lease_id=null,lease_until=null"));
check("platform scheduler token has legacy migration fallback", runner.includes("PLATFORM_SCHEDULER_TOKEN") && runner.includes("HUNT_SCHEDULER_TOKEN"));
check("platform scheduler runs SOC and integration loops separately", runner.includes("/api/internal/hunts/scheduled/run") && runner.includes("/api/internal/integrations/scheduled/run"));
check("internal integration route uses platform scheduler auth", schedulerRoute.includes("authenticatePlatformScheduler"));

check("ThirdPartyEvents is a Hunting table", hunting.includes("ThirdPartyEvents") && hunting.includes("integration_events"));
check("ThirdPartyEvents reads through FORCE-RLS scope", hunting.includes("withRlsScope(sql, scope") && hunting.includes("OcsfClassUid"));
check("external events remain separate from endpoint telemetry", docs.includes("without copying those events into first-party endpoint telemetry") && !ingestion.includes("telemetry_events"));
check("external vulnerability findings do not become applicability proof", docs.includes("do not become applicability proof"));

check("ServiceNow egress uses fixed Table API mapping", egress.includes("/api/now/table/") && egress.includes("short_description"));
check("Jira egress uses fixed issue mapping", egress.includes("/rest/api/3/issue") && egress.includes("projectKey"));
check("SIEM export supports OCSF/canonical formats", schemas.includes("canonical_json") && schemas.includes("ocsf_json") && egress.includes("toOcsfExport"));
check("SIEM export signs outbound body with HMAC-SHA256", egress.includes('createHmac("sha256"') && egress.includes("x-insideer-signature"));
check("delivery persistence stores metadata rather than service-management body", egress.includes("payload: { title: input.title, sourceCaseId") && !egress.includes("payload: { title: input.title, description"));
check("egress delivery is permission-gated", exportRoute.includes('authorizeApi("integrations.manage"') && deliveryRoute.includes('authorizeApi("integrations.manage"'));

check("workspace is permission-gated", page.includes('hasPermission(user.role, "integrations.view")'));
check("connector API separates view and management permissions", integrationRoute.includes('authorizeApi("integrations.view"') && integrationRoute.includes('authorizeApi("integrations.manage"'));
check("connector lifecycle API requires management permission", actionsRoute.includes('authorizeApi("integrations.manage"'));
check("Data Fabric appears in canonical Administration navigation", workspaceRegistry.includes('label: "Data Fabric"') && workspaceRegistry.includes('permissions: ["integrations.view"]'));
check("API contracts publish the integration surface", apiContracts.includes("connector: (connectorId: string)") && apiContracts.includes("webhook: (connectorId: string)") && apiContracts.includes('export: "/api/integrations/export"'));
check("OpenAPI exposes integration bearer auth", openapi.includes("integrationBearer:") && openapi.includes("/integrations/webhook/{connectorId}:"));

check("OpenTelemetry posture is separate from OCSF", observability.includes('securityDataModel: "OCSF"') && observability.includes('platformTelemetry: "OpenTelemetry"'));
check("source does not claim bundled OTel SDK instrumentation", docs.includes("does not bundle a new JavaScript OTel SDK dependency"));
check("UI states OCSF and OpenTelemetry boundaries explicitly", ui.includes("OCSF is security-data semantics") && ui.includes("OpenTelemetry is platform traces, metrics and logs"));
check("syslog integration is an HTTPS gateway, not fake UDP/TCP support", catalog.includes("does not open UDP/TCP listeners") && docs.includes("does not open UDP/TCP 514 listeners"));

if (failures.length) {
  console.error(`\nOpen Data Fabric 0.62 audit failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n${passed}/${passed} Open Data Fabric 0.62 checks passed.`);
