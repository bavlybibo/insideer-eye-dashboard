import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const failures = [];
let checks = 0;
const expectedVersions = new Set([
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
]);
const expectedAgent = "0.20.0-beta.5";
const expectedDocumentedAgent = "0.20.0-beta.5";

async function read(rel) {
  return readFile(path.join(root, rel), "utf8");
}
async function exists(rel) {
  try {
    await stat(path.join(root, rel));
    return true;
  } catch {
    return false;
  }
}
function check(label, condition) {
  checks += 1;
  if (!condition) failures.push(label);
}
function has(source, ...tokens) {
  return tokens.every((token) => source.includes(token));
}

const packageJson = JSON.parse(await read("package.json"));
const dockerfile = await read("Dockerfile");
const compose = await read("docker-compose.yml");
const setup = await read("SETUP-LIVE.ps1");
const envExample = await read(".env.example");
const envProd = await read(".env.production.example");
const common = await read("src/types/agent-control-plane/common.ts");
const heartbeatTypes = await read("src/types/agent-control-plane/heartbeat.ts");
const policyTypes = await read("src/types/agent-control-plane/policy.ts");
const controlSchema = await read("src/schemas/agent-control-plane.schema.ts");
const schema0191 = await read("src/schemas/agent-0191.schema.ts");
const types0191 = await read("src/types/agent-control-plane/agent-0191.ts");
const supportTypes = `${await read("src/types/support.ts")}\n${await read("src/types/support-remote.ts")}`;
const service0191 = await read("src/services/agent-0191.service.ts");
const provider = await read("src/services/attended-support-provider.service.ts");
const commandTrust = await read("src/lib/agents/command-trust.ts");
const migration = await read("database/migrations/021_agent_0191_dashboard_integration.sql");
const closureMigration = await read("database/migrations/022_agent_0191_closure_hardening.sql");
const agentDetail0191 = await read("src/features/agents/components/agent-detail-0191.tsx");
const backup = await read("BACKUP-DATABASE.ps1");
const requestLib = await read("src/lib/api/request.ts");
const boundedBody = await read("src/lib/api/bounded-body.ts");
const retention = await read("src/services/platform/retention-governance.service.ts");
const agentStore = await read("src/repositories/postgres-agent/agent-store.ts");
const policyAuthoring = await read("src/services/agent-policy-authoring.service.ts");
const supportAgent = await read("src/services/attended-support-agent.service.ts");
const supportOperator = await read("src/services/attended-support.service.ts");
const remoteSupportMachine = await read("src/services/remote-support-state-machine.ts");
const readme = await read("README.md");
const agentDocs = await read("docs/AGENT-CONTROL-PLANE-INTEGRATION.md");
const checkLive = await read("CHECK-LIVE.ps1");

check("release version is 0.63.2 Agent 0.19.1 integration", expectedVersions.has(packageJson.version));
check(
  "Docker image version matches release",
  dockerfile.includes(`org.opencontainers.image.version="${packageJson.version}"`),
);
check("Compose image version matches release", compose.includes(`insideer-eye-console:${packageJson.version}`));
check(
  "development environment example matches release",
  envExample.includes(`NEXT_PUBLIC_APP_VERSION="${packageJson.version}"`),
);
check(
  "production environment example matches release",
  envProd.includes(`NEXT_PUBLIC_APP_VERSION="${packageJson.version}"`),
);
check(
  "Docker latest Agent generation is 0.20.0-beta.5",
  dockerfile.includes(`AGENT_LATEST_VERSION="${expectedAgent}"`),
);
check("setup emits Agent 0.20.0-beta.5", setup.includes(`AGENT_LATEST_VERSION=${expectedAgent}`));
check(
  "development environment defaults to Agent 0.20.0-beta.5",
  envExample.includes(`AGENT_LATEST_VERSION=${expectedAgent}`),
);
check(
  "production environment defaults to Agent 0.20.0-beta.5",
  envProd.includes(`AGENT_LATEST_VERSION="${expectedAgent}"`),
);
check(
  "README declares the current external Agent baseline and capability model",
  has(readme, expectedDocumentedAgent, "capability", "external"),
);
check(
  "active Agent docs preserve capability-led authorization",
  has(agentDocs, expectedAgent, "capability", "Version"),
);
check("Dashboard does not ship an Agent build launcher", !(await exists("BUILD-NATIVE-AGENT.ps1")));
check("Dashboard does not ship an Agent connect launcher", !(await exists("CONNECT-NATIVE-AGENT.ps1")));
check("Dashboard does not ship an Agent setup launcher", !(await exists("SETUP-NATIVE-AGENT.ps1")));
check(
  "live check treats Agent as external product",
  has(checkLive, "Current Agent generation", expectedAgent, "External Agent source boundary"),
);

for (const rel of [
  "database/migrations/021_agent_0191_dashboard_integration.sql",
  "database/migrations/022_agent_0191_closure_hardening.sql",
  "src/types/agent-control-plane/agent-0191.ts",
  "src/schemas/agent-0191.schema.ts",
  "src/services/agent-0191.service.ts",
  "src/services/attended-support-provider.service.ts",
  "src/features/agents/components/agent-detail-0191.tsx",
  "src/features/policies/agent-policy-0191-controls.tsx",
  "src/features/support/remote-support-live-panel.tsx",
])
  check(`required Agent 0.19.1 integration file exists: ${rel}`, await exists(rel));

const requiredCapabilities = [
  "health",
  "process_activity",
  "data_movement",
  "network_attribution",
  "usb_port_monitoring",
  "foreground_activity",
  "clipboard_activity",
  "removable_transfer_correlation",
  "typed_containment_commands",
  "response_center",
  "process_tree_response",
  "file_quarantine",
  "hash_indicator_response",
  "selective_program_isolation",
  "forensic_collection",
  "removable_device_control",
  "enterprise_tamper_posture",
  "enterprise_update_rings",
  "enterprise_proxy_private_ca",
  "fleet_health",
  "performance_budgets",
  "adaptive_sensor_control_v1",
  "fleet_performance_reporting_v1",
  "device_health_v1",
  "app_health_resource_v1",
  "endpoint_operations_v1",
  "typed_self_healing_v1",
  "patch_provider_contract_v1",
  "software_provider_contract_v1",
  "signed_release_sbom",
  "software_inventory",
  "provider_cve_exposure",
  "hunting_schema_v1",
  "investigation_timeline",
  "causality_graph",
  "policy_triggered_evidence_snapshots",
  "safe_commands",
  "realtime_event_microbatch_v1",
  "realtime_command_wait_v1",
];
for (const cap of requiredCapabilities)
  check(`current Agent capability is accepted: ${cap}`, common.includes(`"${cap}"`));
check(
  "legacy Agent compatibility capability remains accepted without making it current",
  has(common, '"registry_activity"', '"secure_support_channel"'),
);

for (const eventType of ["agent_tamper_detected", "ai_application_access", "sensitive_data_guard_activity"]) {
  const insiderRisk = await read("src/types/insider-risk.ts");
  check(`Agent 0.19.1 telemetry event accepted: ${eventType}`, insiderRisk.includes(`"${eventType}"`));
}
check(
  "heartbeat accepts adaptive fleet posture",
  has(heartbeatTypes, "adaptiveMode", "queueUtilizationPercent", "hardeningState", "endpointOperations"),
);
check(
  "heartbeat validation covers new posture",
  has(controlSchema, "adaptiveMode", "queueUtilizationPercent", "hardeningState", "endpointOperations"),
);
check(
  "policy contract includes adaptive performance",
  has(
    policyTypes,
    "adaptiveSensorControl",
    "normalLowPriorityDivisor",
    "incidentLowPriorityDivisor",
    "conserveLowPriorityDivisor",
    "recoveryLowPriorityDivisor",
    "highPriorityLatencyTargetMs",
  ),
);
check(
  "policy contract includes endpoint data governance without content collection",
  has(policyTypes, "aiGovernance", "collectPromptContent: false", "sensitiveDataGuard", "collectRawContent: false"),
);
check(
  "policy contract includes endpoint operations",
  has(
    policyTypes,
    'mode: "observe" | "manage"',
    'patchRing: "observe" | "pilot" | "early" | "broad" | "manual"',
    "selfHealingAutomaticActions",
  ),
);
check(
  "policy generation persists all 0.19.1 policy sections",
  has(agentStore, "performance", "ai_governance", "sensitive_data_guard", "endpoint_operations"),
);
check(
  "policy authoring normalizes 0.19.1 controls",
  has(
    policyAuthoring,
    "normalLowPriorityDivisor",
    "highPriorityLatencyTargetMs",
    "aiGovernance",
    "sensitiveDataGuard",
    "endpointOperations",
  ),
);

check(
  "fleet performance schema is exact and bounded",
  has(
    schema0191,
    'z.literal("fleet-performance-v1")',
    'z.enum(["normal", "incident", "conserve", "recovery"])',
    ".min(1).max(16)",
    ".min(100).max(10_000)",
  ),
);
check(
  "endpoint operations schema is exact observe/manage",
  has(schema0191, 'z.literal("endpoint-operations-v1")', 'z.enum(["observe", "manage"])'),
);
check(
  "endpoint action results use exact Agent states",
  has(schema0191, 'z.enum(["verified", "completed", "provider_required", "suppressed", "escalated", "failed"])'),
);
check(
  "provider-reported endpoint completion remains verification-pending",
  has(
    service0191,
    "endpointExecutionTruth",
    "providerReportedTerminal",
    "PROVIDER_ATTESTATION_REQUIRED",
    '"verification_pending"',
  ) ||
    has(
      service0191,
      "endpointExecutionTruth",
      "providerReportedTerminal",
      "PROVIDER_ATTESTATION_REQUIRED",
      "persistedState",
    ),
);
check(
  "endpoint actions are capability-gated by operation family",
  has(
    service0191,
    "endpoint_operations_v1",
    "typed_self_healing_v1",
    "patch_provider_contract_v1",
    "software_provider_contract_v1",
  ),
);
check(
  "self-healing actions are typed",
  has(service0191, "flush_dns", "restart_spooler", "restart_windows_audio", "restart_explorer", "refresh_policy"),
);

check(
  "binary Agent uploads use streaming bounded body reader",
  requestLib.includes("readBinaryBody") &&
    has(boundedBody, "request.body.getReader()", "total > maximumBytes", "reader.cancel"),
);
const evidenceRoute = await read("src/app/api/agent/v1/evidence/snapshots/route.ts");
check(
  "evidence route is JPEG-only and transport-versioned",
  has(evidenceRoute, "image/jpeg", "jpeg-evidence-v1", "readBinaryBody(request, 4 * 1024 * 1024)"),
);
check(
  "evidence upload enforces High/Critical and SHA-256",
  has(service0191, '"high", "critical"', "sha256", "EVIDENCE_OFFSET_INVALID"),
);
check(
  "evidence retention is bounded and expired content is not readable",
  has(service0191, "365 * 86_400_000", "retention_until > now()"),
);
check(
  "duplicate evidence receipts return original stored timestamp",
  has(service0191, "stored_at", "new Date(existing[0].stored_at).toISOString()"),
);
check(
  "evidence snapshots are included in operational snapshot without image bytes",
  !service0191.includes("select image_bytes,sha256,captured_at,offset_seconds") &&
    service0191.includes("evidenceSnapshots"),
);

const frameRoute = await read("src/app/api/agent/v1/support/sessions/[sessionId]/frame/route.ts");
check(
  "native frame route uses current Rust headers",
  has(
    frameRoute,
    "x-remote-session-id",
    "x-frame-captured-at",
    "x-frame-width",
    "x-frame-height",
    "x-display-count",
    "x-remote-transport",
  ),
);
check(
  "native frame route is bounded to 4 MiB JPEG",
  has(frameRoute, "image/jpeg", "readBinaryBody(request, 4 * 1024 * 1024)"),
);
check(
  "live frames require active visible attended session",
  has(provider, 'session.state !== "active"', "visibleSessionBanner"),
);
check(
  "live frame read fails closed outside active visible session",
  has(provider, "s.state='active'", "s.visible_session_banner=true"),
);
check(
  "live frame store is UNLOGGED ephemeral transport",
  migration.includes("create unlogged table if not exists remote_support_live_frames"),
);
check(
  "live frames are excluded from encrypted database backup payload",
  backup.includes("--exclude-table-data=remote_support_live_frames"),
);
check(
  "terminal support paths remove latest frame",
  supportOperator.includes("delete from remote_support_live_frames") &&
    supportAgent.includes("delete from remote_support_live_frames"),
);
check(
  "terminal support paths delete raw input transport rows",
  supportOperator.includes("kind='input'") && supportAgent.includes("kind='input'"),
);
check(
  "acknowledged remote input transport is deleted by cursor",
  has(provider, "cursor is the endpoint's acknowledgement", "kind='input'", "sequence <= ${after}"),
);

for (const capability of [
  "screen_view",
  "mouse_keyboard_control",
  "multi_monitor_virtual_desktop",
  "jit_elevation_broker",
  "typed_it_actions",
]) {
  check(`remote provider capability retained: ${capability}`, supportTypes.includes(`"${capability}"`));
}
check(
  "provider-state contract accepts explicit runtime capability truth",
  has(schema0191, "providerCapabilities", "remoteSupportProviderCapabilities"),
);
check(
  "provider state persists Agent-reported capabilities rather than a hard-coded superset",
  has(provider, "report.providerCapabilities", "providerCapabilities: capabilities") &&
    !provider.includes('providerCapabilities: ["screen_view"'),
);
check(
  "provider state rejects incoherent active control/elevation capability claims",
  has(
    provider,
    "Active remote control requires the provider to report mouse_keyboard_control capability",
    "Active JIT elevation requires the provider to report jit_elevation_broker capability",
  ),
);
check(
  "expired JIT elevation is downgraded on provider refresh",
  has(provider, "elevationExpired", "control_authorized_provider_refresh_required", "effectiveProviderState"),
);
check(
  "operator control/elevation requests require runtime provider capabilities",
  has(remoteSupportMachine, "mouse_keyboard_control", "jit_elevation_broker", "has not reported"),
);
check(
  "employee control/elevation consent rechecks runtime provider capabilities",
  has(
    remoteSupportMachine,
    "no longer reports mouse/keyboard control capability",
    "no longer reports JIT elevation capability",
  ),
);
check(
  "employee authorization expiry uses server-trusted time with bounded clock skew",
  has(supportAgent, "trustedEmployeeActionTime", "serverMs", "serverObservedAt", "accepted clock-skew window"),
);
for (const action of [
  "run_connection_test",
  "collect_diagnostics",
  "flush_dns",
  "renew_ip",
  "restart_explorer",
  "restart_print_spooler",
  "restart_windows_audio",
  "refresh_policy",
  "restart_agent",
]) {
  check(
    `typed remote IT action is modeled: ${action}`,
    types0191.includes(action) || provider.includes(action) || schema0191.includes(action),
  );
}
check(
  "remote input requires employee-approved control",
  has(provider, "mouse_keyboard_control", "Remote input requires employee-approved Control access"),
);
check(
  "remote typed IT action requires provider capability",
  has(provider, "typed_it_actions", "remoteItActionMinimumAccess"),
);
check(
  "remote IT-action receipt binds to exact queued action",
  has(provider, 'events[0].kind !== "it_action"', "requested.action !== receipt.action"),
);
check(
  "remote IT-action receipts are idempotent across lost HTTP responses",
  has(provider, "sameReceipt", "idempotent: true", "already terminal with different evidence"),
);
check(
  "remote provider timestamps reject far-future reports",
  has(provider, "requireSaneProviderTimestamp", "Date.now() + 5 * 60_000"),
);

for (const cap of [
  "view_device_health",
  "view_agent_health",
  "view_network_diagnostics",
  "view_support_context",
  "view_security_summary",
  "view_app_health",
  "view_patch_software",
  "run_self_healing",
  "manage_patch_software",
  "run_connection_test",
  "collect_diagnostics",
  "refresh_policy",
  "restart_agent",
]) {
  check(`technician capability modeled: ${cap}`, types0191.includes(`"${cap}"`));
}
check(
  "technician grants fail closed when Ed25519 signing is not configured",
  has(service0191, "TECHNICIAN_ACCESS_SIGNING_REQUIRED", "commandSigningPosture().configured"),
);
check(
  "technician grants cannot exceed endpoint-requested capabilities",
  has(service0191, "TECHNICIAN_ACCESS_SCOPE_ESCALATION", "requested.has(capability)"),
);
check(
  "technician grant canonical payload contains exact scope and identity evidence",
  has(
    commandTrust,
    "canonicalTechnicianGrantPayload",
    "audienceDeviceId",
    "capabilities",
    "expiresAt",
    "grantedAt",
    "issuedAt",
    "keyId",
    "nonce",
    "reason",
    "scopeDeviceId",
    "sessionId",
    "technician",
  ),
);
check("technician grant signature uses standard Base64", commandTrust.includes('.toString("base64")'));
check("technician grant nonce is fresh", has(commandTrust, "randomBytes(24)", "nonce"));
check("technician end timestamps are validated", service0191.includes("TECHNICIAN_ACCESS_END_TIME_INVALID"));
check(
  "technician approval requires the employee-visible six-digit challenge code",
  has(schema0191, "challengeCode", "/^\\d{6}$/") &&
    has(service0191, "TECHNICIAN_ACCESS_CHALLENGE_CODE_INVALID", "current.challengeCode !== input.challengeCode"),
);
check(
  "technician challenge locks after bounded invalid-code attempts",
  has(service0191, "failed_code_attempts", "Math.min(5", "TECHNICIAN_ACCESS_CHALLENGE_LOCKED") &&
    has(closureMigration, "failed_code_attempts", "between 0 and 5"),
);
check(
  "operator technician snapshot redacts the challenge code",
  has(service0191, "technicianAccess:", "challengeCode: undefined"),
);
check(
  "operator technician UI requires manual endpoint code entry",
  has(agentDetail0191, "6-digit code shown on the employee endpoint", "Verify code + approve", "challengeCode"),
);
check(
  "endpoint operations validates report timestamp freshness",
  has(service0191, "ENDPOINT_OPERATIONS_TIMESTAMP_INVALID", "observedMs > Date.now() + 5 * 60_000"),
);
check(
  "endpoint operations redelivers stable action IDs after delivery lease expiry",
  has(
    service0191,
    "last_delivery_at",
    "delivery_attempts",
    "interval '45 seconds'",
    "actions: rows.map((row) => row.record)",
  ) && has(closureMigration, "agent_endpoint_operations_actions_redelivery_idx"),
);
check(
  "endpoint operation transport preserves requestedAt and provider-attestation intent",
  has(service0191, "requestedAt: createdAt", "requiresProviderAttestation: true") &&
    has(types0191, "requestedAt: string", "requiresProviderAttestation: boolean"),
);
check(
  "endpoint operation result receipts are idempotent across lost HTTP responses",
  has(service0191, "sameReceipt", "idempotent: true", "already has a different execution receipt"),
);
check(
  "technician end uses server-trusted time and is idempotent",
  has(service0191, "accepted clock-skew window", "serverObservedAt", 'rows[0].state === "revoked"', "idempotent: true"),
);

const expectedAgentRoutes = [
  "src/app/api/agent/v1/evidence/snapshots/route.ts",
  "src/app/api/agent/v1/performance/report/route.ts",
  "src/app/api/agent/v1/endpoint-operations/report/route.ts",
  "src/app/api/agent/v1/endpoint-operations/actions/route.ts",
  "src/app/api/agent/v1/endpoint-operations/actions/[actionId]/result/route.ts",
  "src/app/api/agent/v1/technician/access/challenges/route.ts",
  "src/app/api/agent/v1/technician/access/route.ts",
  "src/app/api/agent/v1/technician/access/[sessionId]/end/route.ts",
  "src/app/api/agent/v1/support/sessions/[sessionId]/events/wait/route.ts",
  "src/app/api/agent/v1/support/sessions/[sessionId]/frame/route.ts",
  "src/app/api/agent/v1/support/sessions/[sessionId]/provider-state/route.ts",
  "src/app/api/agent/v1/support/sessions/[sessionId]/actions/[actionId]/result/route.ts",
];
for (const rel of expectedAgentRoutes) check(`Agent 0.19.1 route exists: ${rel}`, await exists(rel));
check(
  "operator endpoint-operations route exists",
  await exists("src/app/api/agents/[agentId]/endpoint-operations/actions/route.ts"),
);
check(
  "operator technician-access route exists",
  await exists("src/app/api/agents/[agentId]/technician-access/route.ts"),
);
check("operator live-frame route exists", await exists("src/app/api/support/sessions/[sessionId]/frame/route.ts"));
check(
  "operator provider-event route exists",
  await exists("src/app/api/support/sessions/[sessionId]/provider-events/route.ts"),
);
check("evidence image route exists", await exists("src/app/api/evidence/snapshots/[evidenceId]/image/route.ts"));

for (const table of [
  "agent_fleet_performance_reports",
  "agent_endpoint_operations_reports",
  "agent_endpoint_operations_actions",
  "agent_evidence_snapshots",
  "agent_technician_access",
  "remote_support_provider_events",
  "remote_support_live_frames",
]) {
  check(`migration creates ${table}`, migration.includes(`table if not exists ${table}`));
  check(`migration classifies ${table}`, migration.includes(`'${table}','environment'`));
}
check(
  "migration applies FORCE RLS to all new scoped tables",
  has(migration, "ENABLE ROW LEVEL SECURITY", "FORCE ROW LEVEL SECURITY", "insideer_scope_policy"),
);
check(
  "migration describes bounded evidence rather than continuous recording",
  has(migration, "Never continuous desktop recording", "not continuous recording"),
);
check(
  "migration rejects generic endpoint command payloads by typed kind check",
  has(
    migration,
    "patch_scan",
    "patch_install",
    "software_install",
    "software_update",
    "software_uninstall",
    "self_heal",
  ),
);

check(
  "agent health retention covers new performance reports",
  has(retention, "agent_fleet_performance_reports", "agent_endpoint_operations_reports"),
);
check(
  "visual evidence has an explicit retention class",
  has(retention, 'dataClass === "visual_evidence"', "agent_evidence_snapshots") &&
    has(closureMigration, "visual_evidence"),
);
check(
  "current Agent remains external with no embedded endpoint implementation",
  !setup.includes("COPY-NATIVE-AGENT-0191") &&
    agentDocs.includes("separate Agent product") &&
    !(await exists("native-agent")),
);
check(
  "Dashboard does not infer 0.19.1 authorization from semantic version comparisons",
  !/0\.19\.1[^\n]{0,100}(>=|<=|localeCompare|semver)/u.test(await read("src/lib/agents/config.ts")),
);
check(
  "Dashboard AI runtime was not resurrected for aiGovernance",
  !(await exists("src/app/api/ai")) && !(await exists("src/app/api/automation")),
);
check(
  "aiGovernance is documented as endpoint governance evidence",
  has(agentDocs, "aiGovernance", "does not restore", "AI"),
);
check(
  "policy privacy hard stops remain false",
  has(
    policyTypes,
    "collectRawFileContent: false",
    "collectScreenContent: false",
    "collectKeystrokes: false",
    "collectClipboardContent: false",
    "collectMessageContent: false",
  ),
);

if (failures.length) {
  console.error(`Agent 0.19.1 Dashboard integration audit failed (${failures.length}/${checks}):`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log(`Agent 0.19.1 Dashboard integration audit passed: ${checks}/${checks}.`);
