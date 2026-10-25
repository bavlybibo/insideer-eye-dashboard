import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));
const hash = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(root, rel))).digest("hex");
const results = [];
function add(control, status, evidenceClass, evidence, notes = []) {
  results.push({
    control,
    component: "dashboard",
    status: typeof status === "boolean" ? (status ? "pass" : "fail") : status,
    evidenceClass,
    environment: evidenceClass === "STATIC" ? "source-tree" : "external-qualification-required",
    evidence,
    notes,
    timestamp: new Date().toISOString(),
  });
}
function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
function duplicateEnvKeys(rel, securityKeys) {
  const counts = new Map();
  for (const raw of read(rel).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const key = line.slice(0, line.indexOf("=")).trim();
    if (!securityKeys.has(key)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([key, count]) => `${rel}:${key}x${count}`);
}

const pkg = JSON.parse(read("package.json"));
const nextVersion = pkg.dependencies?.next ?? "0.0.0";
const parts = nextVersion.replace(/^[^0-9]*/, "").split(".").map(Number);
const nextPatched = parts[0] > 16 || (parts[0] === 16 && (parts[1] > 3 || (parts[1] === 3 && parts[2] >= 3)));
add("BUILD-LOCKFILE", exists("package-lock.json") ? "pass" : "fail", "STATIC", exists("package-lock.json") ? ["package-lock.json"] : [], ["A clean npm ci cannot be qualified without a genuine committed lockfile."]);
add("NEXT-SECURITY-BASELINE", nextPatched, "STATIC", [`package.json next=${nextVersion}`]);
add("PINNED-NODE-NPM-TOOLCHAIN", pkg.engines?.node === "22.16.0" && pkg.engines?.npm === "10.9.2" && pkg.packageManager === "npm@10.9.2", "STATIC", ["package.json"]);

const lease = read("src/repositories/postgres-insider-risk/db-lease-coordinator.ts");
add("DB-AUTHORITY-REMEDIATION-LEASE", lease.includes("lease_expires_at=now()") && lease.includes("for update skip locked") && lease.includes("lease_token=gen_random_uuid"), "STATIC", ["src/repositories/postgres-insider-risk/db-lease-coordinator.ts"]);
const commandStore = read("src/repositories/postgres-agent/command-store.ts");
add("DB-AUTHORITY-COMMAND-DELIVERY", commandStore.includes("delivery_lease_until = now()") && commandStore.includes("for update skip locked"), "STATIC", ["src/repositories/postgres-agent/command-store.ts"]);
const fabricSync = read("src/services/data-fabric/sync.ts");
const fabricConnectors = read("src/services/data-fabric/connectors.ts");
const scheduledHunt = read("src/services/soc/scheduled-hunt.service.ts");
const schedulingSources = fabricSync + fabricConnectors + scheduledHunt;
const remainingAppClockScheduling = /(?:nextSyncAt|nextRunAt|leaseUntil|retryAt|next_attempt|next_run)[^\n]{0,180}(?:Date\.now\(|new Date\(|toISOString\()/i.test(schedulingSources);
const usesDbClockPrimitive = fabricConnectors.includes("dbClock") && scheduledHunt.includes("dbClock") && fabricSync.includes("nextSyncDelayMs");
add("DB-AUTHORITY-SYSTEM-WIDE-SCHEDULING", !remainingAppClockScheduling && usesDbClockPrimitive, "STATIC", ["src/repositories/postgres-insider-risk/db-clock.ts", "src/services/data-fabric/sync.ts", "src/services/data-fabric/connectors.ts", "src/services/soc/scheduled-hunt.service.ts"], remainingAppClockScheduling || !usesDbClockPrimitive ? ["Distributed absolute schedule truth must be PostgreSQL-derived."] : []);

const directBodyPattern = /request\.(?:json|text|arrayBuffer)\s*\(/;
const bodyViolations = walk(path.join(root, "src")).filter((p) => /\.(?:ts|tsx)$/.test(p)).flatMap((p) => directBodyPattern.test(fs.readFileSync(p, "utf8")) ? [path.relative(root, p)] : []);
add("BOUNDED-REQUEST-BODIES", bodyViolations.length ? "fail" : "pass", "STATIC", bodyViolations.length ? bodyViolations : ["src/lib/api/bounded-body.ts"]);
const limiter = read("src/lib/security/bounded-rate-limiter.ts");
const ipPolicy = read("src/lib/security/client-address.ts");
add("BOUNDED-RATE-LIMITER", limiter.includes("maximumKeys") && limiter.includes("makeRoom") && limiter.includes("expiresAt"), "STATIC", ["src/lib/security/bounded-rate-limiter.ts"]);
add("TRUSTED-CLIENT-IP-POLICY", ipPolicy.includes("trustedProxyHeaders") && ipPolicy.includes("direct-client"), "STATIC", ["src/lib/security/client-address.ts"]);

const providerAuth = read("src/services/remediation/provider-auth.ts");
const envFiles = [".env.example", ".env.production.example", "deployment/runtime.env.example"].filter(exists);
const envText = envFiles.map(read).join("\n");
add("SCOPED-PROVIDER-IDENTITY", providerAuth.includes("remediation_provider_identities") && providerAuth.includes("revoked_at") && !envText.includes("ENDPOINT_REMEDIATION_PROVIDER_TOKEN_SHA256"), "STATIC", ["src/services/remediation/provider-auth.ts", "database/migrations/036_qualification_recovery_leases.sql"]);
const runtimeGrants = read("database/runtime-role-grants.sql");
add("PROVIDER-IDENTITY-RUNTIME-ISOLATION", runtimeGrants.includes("revoke all on table remediation_provider_identities from insideer_runtime"), "STATIC", ["database/runtime-role-grants.sql", "database/migrations/036_qualification_recovery_leases.sql"]);
const providerLifecycle = read("src/services/remediation/provider-identity-lifecycle.ts");
const providerLifecycleMigration = read("database/migrations/037_provider_credential_lifecycle.sql");
const providerAdminGrants = read("database/provider-admin-role-grants.sql");
const providerLifecycleImplemented = providerLifecycle.includes("issueRemediationProviderCredential") && providerLifecycle.includes("rotateRemediationProviderCredential") && providerLifecycle.includes("revokeRemediationProviderCredential") && providerLifecycleMigration.includes("expires_at") && providerLifecycleMigration.includes("grace_until") && providerLifecycleMigration.includes("remediation_provider_identity_events") && providerAdminGrants.includes("insideer_provider_admin") && providerAuth.includes("expires_at > now()") && providerAuth.includes("grace_until > now()");
add("PROVIDER-CREDENTIAL-ROTATION-REVOCATION", providerLifecycleImplemented, "STATIC", ["src/services/remediation/provider-identity-lifecycle.ts", "src/services/remediation/provider-auth.ts", "database/migrations/037_provider_credential_lifecycle.sql", "database/provider-admin-role-grants.sql"], ["PostgreSQL execution evidence is tracked separately."]);

const oidcVerifier = read("src/lib/auth/oidc-token-verifier.ts");
const oidcVerifierCore = read("src/lib/auth/oidc-token-verifier-core.ts");
add(
  "OIDC-MATURE-LIBRARY",
  pkg.dependencies?.jose === "6.2.12" &&
    oidcVerifierCore.includes('from "jose"') &&
    oidcVerifierCore.includes("createRemoteJWKSet") &&
    oidcVerifierCore.includes("jwtVerify") &&
    !oidcVerifier.includes("oidc-token\""),
  "STATIC",
  ["package.json", "package-lock.json", "src/lib/auth/oidc-token-verifier.ts", "src/lib/auth/oidc-token-verifier-core.ts"],
  ["The application verifier uses pinned jose 6.2.12; the custom verifier is outside the runtime adapter path."],
);
const cspFiles = [];
for (const p of [...walk(path.join(root, "src")), path.join(root, "next.config.ts")].filter(fs.existsSync)) {
  if (!/\.(?:ts|tsx|js|mjs)$/.test(p)) continue;
  if (fs.readFileSync(p, "utf8").includes("unsafe-inline")) cspFiles.push(path.relative(root, p));
}
add("STRICT-CSP", cspFiles.length ? "fail" : "pass", "STATIC", cspFiles.length ? cspFiles : ["src/proxy.ts"]);

const trustedProxyCore = read("src/lib/security/trusted-proxy-core.ts");
const trustedProxyWrapper = read("src/lib/security/trusted-proxy.ts");
const runtimeConfig = read("src/config/runtime.ts");
const prodCheck = read("scripts/check-production-config.mjs");
const proxyTests = read("tests/unit/trusted-proxy-device-boundary.test.mjs");
const duplicateSecurityEnv = envFiles.flatMap((rel) => duplicateEnvKeys(rel, new Set(["TRUST_PROXY", "TRUST_PROXY_NETWORK_BOUNDARY", "TRUST_PROXY_SHARED_SECRET", "TRUST_PROXY_PREVIOUS_SHARED_SECRET", "TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT", "AGENT_AUTH_MODE"])));
const proxyBoundarySource = trustedProxyCore.includes("networkBoundaryDeclared") && trustedProxyCore.includes("expectedSharedSecret") && trustedProxyWrapper.includes('TRUST_PROXY_NETWORK_BOUNDARY === "enforced"') && runtimeConfig.includes('TRUST_PROXY_NETWORK_BOUNDARY') && prodCheck.includes("cannot itself prove ingress/firewall isolation") && proxyTests.includes("not authoritative without the declared network boundary");
add("TRUSTED-MTLS-INGRESS-BOUNDARY-SOURCE", proxyBoundarySource, "STATIC", ["src/lib/security/trusted-proxy-core.ts", "src/lib/security/trusted-proxy.ts", "src/config/runtime.ts", "scripts/check-production-config.mjs", "tests/unit/trusted-proxy-device-boundary.test.mjs"], ["This validates application-side fail-closed policy only; network isolation/header stripping requires integration evidence."]);
const proxyRotation = trustedProxyCore.includes("previousSharedSecret")
  && trustedProxyCore.includes("previousSecretExpiresAt")
  && trustedProxyCore.includes("expiryMs <= nowMs")
  && trustedProxyWrapper.includes("TRUST_PROXY_PREVIOUS_SHARED_SECRET")
  && runtimeConfig.includes("TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT")
  && proxyTests.includes("bounded previous-key rotation window");
add("TRUSTED-PROXY-SECRET-ROTATION", proxyRotation, "STATIC", ["src/lib/security/trusted-proxy-core.ts", "src/lib/security/trusted-proxy.ts", "src/config/runtime.ts", "tests/unit/trusted-proxy-device-boundary.test.mjs"], ["Exactly one previous hop secret may overlap until an explicit expiry; the current secret remains mandatory."]);
add("SECURITY-ENV-KEYS-NON-DUPLICATED", duplicateSecurityEnv.length === 0, "STATIC", duplicateSecurityEnv.length ? duplicateSecurityEnv : envFiles, duplicateSecurityEnv.length ? ["Duplicate security keys can silently override the intended production boundary."] : []);

const deviceAuth = read("src/lib/agents/auth.ts");
const deviceIdentity = read("src/lib/agents/device-identity.ts");
const deviceCore = read("src/lib/agents/device-identity-core.ts");
const deviceLifecycle = read("src/services/agent-control-plane/device-identity-lifecycle.ts");
const deviceMigration = read("database/migrations/038_agent_device_mtls_identity.sql");
const deviceMtlsSourceClosed = deviceAuth.includes('authMode === "mtls-proxy"') && deviceAuth.includes('authMode !== "legacy-bearer"') && deviceIdentity.includes("trustedProxyHeaders") && deviceCore.includes("extractTrustedMtlsPeer") && deviceLifecycle.includes("issueAgentDeviceCredential") && deviceLifecycle.includes("rotateAgentDeviceCredential") && deviceLifecycle.includes("revokeAgentDeviceCredential") && deviceMigration.includes("agent_device_credentials");
add("DEVICE-MTLS-LIFECYCLE-SOURCE", deviceMtlsSourceClosed, "STATIC", ["src/lib/agents/auth.ts", "src/lib/agents/device-identity.ts", "src/lib/agents/device-identity-core.ts", "src/services/agent-control-plane/device-identity-lifecycle.ts", "database/migrations/038_agent_device_mtls_identity.sql"]);
const noBearerFallback = deviceAuth.includes('if (config.authMode === "mtls-proxy")') && deviceAuth.includes('if (config.authMode !== "legacy-bearer")') && !deviceAuth.includes("authenticateAgentDevicePeer(request).catch") && !deviceAuth.includes("?? bearerToken");
add("DEVICE-MTLS-NO-SILENT-BEARER-FALLBACK", noBearerFallback, "STATIC", ["src/lib/agents/auth.ts"]);
const claimsAreAssertions = deviceIdentity.includes("evaluateDeviceCredential(credential") && proxyTests.includes("device claim headers are assertions only") && deviceIdentity.includes("credential.tenantId") && deviceIdentity.includes("credential.environmentId");
add("DEVICE-MTLS-CLAIMS-NON-AUTHORITY", claimsAreAssertions, "STATIC", ["src/lib/agents/device-identity.ts", "tests/unit/trusted-proxy-device-boundary.test.mjs"]);
const serialBinding = deviceCore.includes("normalizeCertificateSerial")
  && deviceCore.includes("if (credential.certificateSerial)")
  && deviceCore.includes("!peerSerial")
  && read("tests/unit/device-identity.test.mjs").includes("00:01:ab")
  && read("tests/unit/device-identity.test.mjs").includes("SERIAL_MISMATCH");
add("DEVICE-MTLS-SERIAL-CROSS-CHECK", serialBinding, "STATIC", ["src/lib/agents/device-identity-core.ts", "tests/unit/device-identity.test.mjs"], ["Fingerprint remains the canonical lookup identity; a stored serial becomes a mandatory peer cross-check."]);
const fleetReadiness = read("src/services/agent-control-plane/fleet.service.ts");
const postureContract = JSON.parse(read("SECURITY_POSTURE_CONTRACT.json"));
const fleetTruth = fleetReadiness.includes('config.authMode === "mtls-proxy"')
  && fleetReadiness.includes("Trusted mTLS ingress device identity")
  && fleetReadiness.includes("Legacy scoped bearer credential compatibility mode")
  && !fleetReadiness.includes("bearer_credential_now_mtls_planned")
  && !fleetReadiness.includes("production mTLS handoff prepared")
  && postureContract.productionAgentAuthMode === "mtls-proxy"
  && postureContract.sessionBridgeProcessProvenance === "system-launched-ephemeral-one-action";
add("FLEET-RUNTIME-AUTH-POSTURE", fleetTruth, "STATIC", ["src/services/agent-control-plane/fleet.service.ts", "SECURITY_POSTURE_CONTRACT.json"], ["Fleet readiness reports the configured auth mode and leaves real mTLS ingress evidence integration-blocked."]);
add("DEVICE-MTLS-INGRESS-HANDSHAKE", "blocked", "INTEGRATION", ["MTLS_INGRESS_DEPLOYMENT.md"], ["Requires a real CA/ingress, external-header stripping, restricted network hop and certificate handshake/revocation tests."]);

add("POSTGRES-FAILURE-INJECTION", "blocked", "INTEGRATION", ["tests/integration/qualification-remediation-provider-leases.test.mjs", "scripts/qualification/run-postgres-qualification.sh"], ["Requires a migrated real PostgreSQL test database."]);
add("SESSION-BRIDGE-SOURCE-ARCHITECTURE", postureContract.sessionBridgeProtocol === 2 && postureContract.sessionBridgePipeOwner === "LocalSystem" && postureContract.sessionBridgeProcessProvenance === "system-launched-ephemeral-one-action" ? "pass" : "fail", "STATIC", ["SECURITY_POSTURE_CONTRACT.json"], ["Pass 5 contract records SYSTEM-launched one-action bridge provenance; target compile/native evidence remains separate."]);
add("SESSION-BRIDGE-TARGET-COMPILE", "blocked", "TARGET-COMPILE", [], ["No trusted Rust toolchain/Windows target is available here."]);
add("SESSION-BRIDGE-NATIVE-MATRIX", "blocked", "NATIVE", [], ["Requires native Windows console/RDP/multi-session adversarial execution."]);
add("WINDOWS-NATIVE-LIFECYCLE", "blocked", "NATIVE", [], ["Requires clean Windows qualification host."]);
add("AGENT-SOAK-24-72H", "blocked", "SOAK", [], ["Requires installed Windows endpoint and extended runtime."]);

const counts = {};
for (const r of results) {
  counts[r.evidenceClass] ??= { pass: 0, fail: 0, blocked: 0, "not-run": 0 };
  counts[r.evidenceClass][r.status]++;
}
const report = {
  schemaVersion: "5.0",
  generatedAt: new Date().toISOString(),
  candidate: {
    packageJsonSha256: hash("package.json"),
    packageLockSha256: exists("package-lock.json") ? hash("package-lock.json") : null,
    node: pkg.engines?.node ?? null,
    npm: pkg.engines?.npm ?? null,
    next: nextVersion,
  },
  counts,
  controls: results,
  verdict: results.every((r) => r.status === "pass") ? "QUALIFIED" : "NOT QUALIFIED",
};
const out = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.verdict === "QUALIFIED" ? 0 : 2;
