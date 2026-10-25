import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let passed = 0;
let failed = 0;
const failures = [];

function text(path) {
  return readFileSync(join(root, path), "utf8");
}
function check(label, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${label}`);
  } else {
    failed += 1;
    failures.push(`${label}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}
function has(path, ...needles) {
  if (!existsSync(join(root, path))) return false;
  const source = text(path);
  return needles.every((needle) => source.includes(needle));
}

const pkg = JSON.parse(text("package.json"));
check(
  "0.56 package version identifies unified endpoint identity/support",
  [
    "0.56.0-unified-endpoint-identity-support",
    "0.56.1-product-closure-cleanup",
    "0.58.0-detection-engineering-hunt-to-rule",
    "0.59.0-incident-case-evidence-management",
    "0.60.0-endpoint-remediation-patch-management",
    "0.61.0-exposure-remediation",
    "0.62.0-open-data-fabric-integrations",
    "0.63.0-enterprise-security-closure",
    "0.63.1-enterprise-ga-hardening",
    "0.63.2-agent-0191-dashboard-integration",
    "0.63.3-r1-session-freshness",
    "0.63.3-r2-multitenant-auth",
    "0.63.3-r3-support-query-refactor",
    "0.63.3-r4-support-realtime",
    "0.63.3-r5-remote-support-state-machine",
    "0.63.3-r6-remote-rbac-step-up",
    "0.63.3-r8-dashboard-architecture-cleanup",
    "0.63.3-r10-reproducible-builds",
    "0.63.3-r11-persistence-normalization",
    "0.63.3-r12-production-runtime-closure",
    "0.63.3-r13.1-shell-navigation",
    "0.63.3-r13.5-product-language-states",
  ].includes(String(pkg.version)),
);
check(
  "integration review history is retained without root release clutter",
  text("CHANGELOG.md").includes("0.56.0-unified-endpoint-identity-support") &&
    !existsSync(join(root, "DASHBOARD-055-AGENT-0145-INTEGRATION-REVIEW.md")),
);
check("migration 014 exists", existsSync(join(root, "database/migrations/014_unified_endpoint_identity_support.sql")));
const migration = text("database/migrations/014_unified_endpoint_identity_support.sql");
for (const table of [
  "endpoint_identity_links",
  "support_tickets",
  "support_messages",
  "support_message_receipts",
  "remote_support_sessions",
  "remote_support_audit_entries",
  "agent_support_revisions",
]) {
  check(`migration creates ${table}`, migration.includes(`create table if not exists ${table}`));
}
check(
  "support/identity tables use FORCE RLS",
  migration.includes("FORCE ROW LEVEL SECURITY") && migration.includes("insideer_scope_policy"),
);
check("support content boundary is documented in schema", migration.includes("This content is not endpoint telemetry"));
check("remote support boundary is attended/not hidden", migration.includes("never a hidden remote-control channel"));

check(
  "Agent capability enum accepts registry + realtime 0.14.5 lanes",
  has(
    "src/types/agent-control-plane/common.ts",
    "registry_activity",
    "realtime_event_microbatch_v1",
    "realtime_command_wait_v1",
  ),
);
check("heartbeat fidelity is modeled", has("src/types/agent-control-plane/heartbeat.ts", "fidelity"));
check(
  "telemetry 1.1 ordering/P0-P3 is modeled",
  has("src/types/insider-risk.ts", '"1.1"', "agentSessionId", "transportSequence", "deliveryPriority"),
);
check("registry persistence event is accepted", has("src/types/insider-risk.ts", "registry_persistence_change"));
check(
  "command result execution receipt is modeled",
  has("src/types/agent-control-plane/commands.ts", "AgentCommandExecutionReceipt", "receipt"),
);
check("command wait endpoint exists", existsSync(join(root, "src/app/api/agent/v1/commands/wait/route.ts")));
check(
  "command delivery supports Ed25519 signing",
  has("src/lib/agents/command-trust.ts", 'algorithm: "ed25519"', "randomBytes(24)", "audienceDeviceId", "issuedAt"),
);
check(
  "command signing occurs on delivery path",
  has("src/services/agent-control-plane/command.service.ts", "signAgentCommand"),
);
check(
  "command trust env is documented",
  has(".env.example", "AGENT_COMMAND_SIGNING_KEY_ID", "AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64") &&
    has(".env.production.example", "AGENT_COMMAND_SIGNING_KEY_ID", "AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64"),
);
check("command signing key generator exists", existsSync(join(root, "tools/generate-agent-command-signing-key.mjs")));
check(
  "control-plane default latest Agent generation is 0.20.0-beta.5",
  has(
    "src/lib/agents/config.ts",
    'DEFAULT_TESTED_AGENT_VERSION = "0.20.0-beta.5"',
    "latestAgentVersion",
    "default(DEFAULT_TESTED_AGENT_VERSION)",
  ),
);
check(
  "P0 readiness uses negotiated capabilities instead of version gating",
  has(
    "src/services/agent-p0-readiness.service.ts",
    'agent.capabilities.includes("health")',
    'agent.capabilities.includes("safe_commands")',
  ),
);
check(
  "Agent enrollment remains capability-led and version-neutral in product copy",
  has("src/features/agents/components/agent-enrollment-drawer.tsx", "Agent enrollment") &&
    has("src/components/operational/endpoint-action-rail.tsx", "Capabilities ready"),
);
check(
  "Enrollment copy command uses the installed signed Agent secure helper",
  has(
    "src/services/agent-control-plane/shared.ts",
    "ENROLL-WINDOWS-AGENT.ps1",
    "Read-Host",
    "-AsSecureString",
    "-EnrollmentToken $token",
    "-RequireAuthenticode",
    "agentControlPlaneBaseUrl",
  ) &&
    has(
      "src/features/agents/components/agent-enrollment-drawer.tsx",
      "Run from elevated PowerShell after installing the signed Agent MSI",
      "installed enrollment command",
      "compatibility-only",
    ),
);

for (const route of [
  "src/app/api/agent/v1/support/wait/route.ts",
  "src/app/api/agent/v1/support/tickets/route.ts",
  "src/app/api/agent/v1/support/messages/route.ts",
  "src/app/api/agent/v1/support/receipts/route.ts",
  "src/app/api/agent/v1/support/tickets/[ticketId]/close/route.ts",
  "src/app/api/agent/v1/support/sessions/[sessionId]/action/route.ts",
  "src/app/api/support/route.ts",
  "src/app/api/support/messages/route.ts",
  "src/app/api/support/sessions/route.ts",
  "src/app/api/support/sessions/[sessionId]/action/route.ts",
  "src/app/api/support/tickets/[ticketId]/close/route.ts",
])
  check(`route exists ${route.replace("src/app/api/", "/api/")}`, existsSync(join(root, route)));

check(
  "support permissions are separate from user visibility",
  has(
    "src/types/auth.ts",
    "support.view",
    "support.message",
    "support.remote.view",
    "support.remote.control",
    "support.remote.end",
  ),
);
check(
  "support service never audits message body",
  has("src/services/support.service.ts", "messageContentLogged: false"),
);
check(
  "receipt lifecycle includes displayed/acknowledged/replied",
  has("src/services/support.service.ts", "displayed: 3", "acknowledged: 4", "replied: 5"),
);
check(
  "remote support starts view-only with visible banner",
  has("src/services/attended-support.service.ts", 'accessLevel: "view_only"', "visibleSessionBanner: true"),
);
check(
  "remote control requires separate employee consent",
  has(
    "src/services/remote-support-state-machine.ts",
    "upgrade_control",
    "requiresEmployeeConsent: true",
    "employee_consented_control",
  ),
);
check(
  "JIT elevation is separate and bounded",
  has("src/services/remote-support-state-machine.ts", "employee_consented_elevation", "10 * 60_000"),
);
check(
  "employee pause/resume/end are implemented",
  has("src/services/remote-support-state-machine.ts", 'action === "pause"', 'action === "resume"', 'action === "end"'),
);
check(
  "provider truth remains media_provider_pending",
  has("src/services/attended-support.service.ts", "media_provider_pending"),
);

check("identity merge service exists", existsSync(join(root, "src/services/identity-link.service.ts")));
check(
  "identity link IDs are deterministic and first insert is valid",
  has(
    "src/repositories/identity-link.repository.ts",
    "identityLinkId",
    "id, tenant_id, organization_id, environment_id",
  ),
);
check(
  "identity link conflict target matches full unique scope",
  has(
    "src/repositories/identity-link.repository.ts",
    "on conflict (tenant_id, organization_id, environment_id, endpoint_user_key, device_id)",
  ),
);
check(
  "synthetic endpoint IDs are not auto-matched",
  has("src/persistence/identity/identity-link.ts", 'raw.startsWith("endpoint:")', 'raw.startsWith("agent-owner:")'),
);
check(
  "exact username is the only automatic IAM link",
  has("src/services/identity-link.service.ts", '"exact_username"'),
);
check(
  "explicit links override automatic observation",
  has("src/services/identity-link.service.ts", 'link.matchMethod === "explicit"'),
);
check(
  "IAM authority fields are preserved",
  has(
    "src/services/identity-link.service.ts",
    'authority: "iam"',
    'authoritativeFields: ["name", "email", "role", "department", "accountState", "directorySource", "lastLogin"]',
  ),
);
check(
  "unmatched endpoint identities remain endpoint-only",
  has("src/services/identity-link.service.ts", 'authority: "endpoint_only"'),
);
check(
  "explicit identity link API exists and requires users.manage",
  existsSync(join(root, "src/app/api/identity-links/route.ts")) &&
    has("src/app/api/identity-links/route.ts", 'authorizeApi("users.manage"', "setExplicitIdentityLink"),
);
check(
  "explicit identity links require an observed endpoint and valid IAM target",
  has("src/services/identity-link.service.ts", "findIamUserById") &&
    has("src/repositories/identity-link.repository.ts", "Endpoint identity observation was not found for this device."),
);
check(
  "explicit identity link mutation is audited",
  has("src/services/identity-link.service.ts", 'type: "identity.endpoint_link.explicit"', 'matchMethod: "explicit"'),
);
check(
  "Device identity linker uses centralized client adapter",
  existsSync(join(root, "src/services/identity-link.client.ts")) &&
    has("src/features/devices/components/device-identity-linker.tsx", "createExplicitIdentityLink") &&
    !text("src/features/devices/components/device-identity-linker.tsx").includes('fetch("/api/'),
);
const userService = text("src/services/user.service.ts");
check(
  "User service no longer replaces IAM just because telemetry exists",
  !userService.includes(
    "if (snapshot.agents.length || snapshot.events.length) {\n      return endpointUserManagementData(snapshot);",
  ),
);
check("User service emits unified identity mode", userService.includes('mode: "unified"'));
check("User 360 service exists", existsSync(join(root, "src/services/user-360.service.ts")));
check(
  "User 360 includes P0-P3, registry, transport and fidelity",
  has(
    "src/services/user-360.service.ts",
    "priorityCounts",
    "registryPersistenceEvents",
    "highestTransportSequence",
    "sensorFidelity",
  ),
);

check(
  "Support workspace is in canonical Operations navigation",
  has("src/config/workspace-registry.ts", 'label: "Support"', 'href: "/support"', 'areaLabel: "Operations"'),
);
check(
  "Support workspace keeps provider truth separate",
  has(
    "src/features/support/support-ticket-context-panel.tsx",
    "providerState",
    "providerCapabilities",
    "Authorization exists, but the Agent has not attested screen-view capability",
  ) &&
    has(
      "src/features/support/remote-support-live-panel.tsx",
      "Consent or session state alone never creates a screen surface",
    ),
);
check(
  "User detail is Unified User 360",
  has("src/app/(platform)/users/[userId]/page.tsx", "Unified User 360", "IAM remains authoritative", "P0"),
);
check(
  "Device detail pivots to User 360/support",
  has(
    "src/features/devices/components/device-detail-workspace.tsx",
    "Open User 360",
    "Support operations",
    "Identity not linked",
  ),
);
check(
  "Network page resolves endpoint user IDs to unified users",
  has("src/app/(platform)/network/page.tsx", "NetworkWorkspacePage", 'requirePagePermission("network.view")') &&
  has("src/features/network-workspace/network-workspace-page.tsx", "EndpointNetworkOverview", "getUserManagementData(user)") &&
  has("src/features/network-workspace/endpoint-network-overview.tsx", "identityByEndpointKey", "IAM linked", "Endpoint identity"),
);
check(
  "Applications page surfaces unified observed people",
  has("src/app/(platform)/applications/page.tsx", "identityByEndpointKey", "Endpoint observed", "observedPeople") &&
    has("src/features/soc/application-inventory-workspace.tsx", "Observed people", "/users/"),
);
check(
  "Agent detail contains support tab",
  has("src/features/agents/components/agent-detail-workspace.tsx", "AgentSupportTab"),
);
check(
  "Overview surfaces support plane",
  has(
    "src/app/(platform)/page.tsx",
    "getSupportQueuePage",
    "supportAttention",
    'label: "Employee support"',
    'href: "/support"',
  ),
);
check(
  "Incident detail offers deliberate Contact employee pivot",
  has("src/features/incidents/components/incident-detail-workspace.tsx", "IncidentContextRail") &&
    has("src/features/incidents/components/incident-workbench-rails.tsx", "Contact employee", "/support?incident="),
);
check(
  "Enterprise Platform surfaces identity link + command trust posture",
  has("src/app/(platform)/enterprise-platform/page.tsx", "Endpoint identity", "Agent command trust"),
);
check(
  "Support state conflicts use a typed API error",
  has("src/types/api.ts", "STATE_CONFLICT") && !text("src/app/api/support/messages/route.ts").includes('"CONFLICT"'),
);
check(
  "Detections resolve endpoint identities to canonical User 360",
  has("src/services/operational-alert-identity.service.ts", "userCanonicalId", "endpointUserKeys") &&
    has("src/features/alerts/alerts-workspace.tsx", "userDisplayName", "AlertsContextRail") &&
    has("src/features/alerts/alerts-context-rail.tsx", "/users/"),
);
check(
  "Detection API returns identity-enriched alert context",
  has("src/app/api/alerts/route.ts", "enrichOperationalAlertsWithIdentity", "getUserManagementData"),
);
check(
  "Incident context resolves a canonical person without rewriting evidence IDs",
  has("src/app/(platform)/incidents/[incidentId]/page.tsx", "relatedIdentity", "endpointUser.id"),
);
check(
  "Incident Support pivot carries person context without auto-send",
  has("src/features/incidents/components/incident-detail-workspace.tsx", "IncidentContextRail", "relatedIdentity") &&
    has("src/features/incidents/components/incident-workbench-rails.tsx", "&user=", "Contact employee") &&
    has("src/app/(platform)/support/page.tsx", "context.user", "getMostRecentSupportTicketIdForIamUser") &&
    has("src/features/support/support-workspace-overview.tsx", "Nothing was sent automatically"),
);
check(
  "Support incident context defaults to Security prompt but still requires explicit send",
  has(
    "src/features/support/support-workspace.tsx",
    "defaultSecurityPrompt={Boolean(contextIncidentId)}",
    "sendMessage",
  ) && has("src/features/support/support-conversation.tsx", "setSecurityPrompt(defaultSecurityPrompt)", "onSend"),
);

check(
  "API contracts publish command/support routes",
  has("src/config/api-contracts.ts", "commandWait", "supportWait", "supportTickets", "supportSessionAction") &&
    has("src/config/api-contracts.ts", 'workspace: "/api/support"'),
);
check(
  "OpenAPI maps support request schemas",
  has("scripts/generate-openapi.mjs", "AgentSupportTicketInput", "SupportRemoteSessionInput"),
);
check(
  "generated OpenAPI contains Agent support paths",
  has("openapi/insideer-eye-api.yaml", "/agent/v1/support/tickets:", "/support/sessions:"),
);
check(
  "no generic remote shell is introduced by 0.56 support domain",
  ![
    text("src/services/support.service.ts"),
    text("src/services/attended-support.service.ts"),
    text("src/services/attended-support-agent.service.ts"),
  ]
    .join("\n")
    .match(/powershell|cmd\.exe|generic shell|arbitrary executable/i),
);

console.log(`\n${passed}/${passed + failed} Agent 0.14.5 unified integration checks passed.`);
if (failed) {
  console.error("\nIntegration audit failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
