import process from "node:process";

import { environmentProfiles, validateEnvironmentBoundary } from "../deployment/environment-contract.mjs";
import { loadEnvironmentFiles } from "./load-env-files.mjs";

const migrationOnly = process.argv.includes("--migration");
const strict = process.argv.includes("--production") || migrationOnly || process.env.INSIDEER_STRICT_CONFIG === "true";
const loadedEnvironmentFiles = loadEnvironmentFiles({ production: strict });
const errors = [];
const warnings = [];
const environmentName = process.env.INSIDEER_ENVIRONMENT?.trim();
const environmentProfile = environmentProfiles[environmentName];
errors.push(...validateEnvironmentBoundary(process.env, { strict, migrationOnly }));

const databaseSslMode = process.env.DATABASE_SSL?.trim() || "disable";
if (!["disable", "require", "verify-full"].includes(databaseSslMode)) {
  errors.push("DATABASE_SSL must be disable, require, or verify-full.");
}
if (environmentProfile?.tlsRequired && databaseSslMode !== "verify-full") {
  errors.push(`${environmentName} requires DATABASE_SSL=verify-full for CA and hostname verification.`);
}

function isPlaceholder(value) {
  return /REPLACE_|CHANGE_ME|CHANGEME/iu.test(value);
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    errors.push(`${name} is required.`);
    return;
  }
  if (isPlaceholder(value)) errors.push(`${name} still contains a placeholder value.`);
}

function isLoopbackHostname(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
}

function validUrl(name, { https = false, originOnly = false, allowLoopbackHttp = false } = {}) {
  const value = process.env[name]?.trim();
  if (!value) return;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) errors.push(`${name} must use HTTP or HTTPS.`);
    const loopbackHttp = allowLoopbackHttp && url.protocol === "http:" && isLoopbackHostname(url.hostname);
    if (https && url.protocol !== "https:" && !loopbackHttp) errors.push(`${name} must use HTTPS, except for a loopback-only local deployment.`);
    if (url.username || url.password) errors.push(`${name} must not contain credentials.`);
    if (originOnly && (url.pathname !== "/" || url.search || url.hash)) {
      errors.push(`${name} must contain an origin only, without a path, query, or fragment.`);
    }
  } catch {
    errors.push(`${name} must be a valid absolute URL.`);
  }
}

function validOriginList(name, { https = false } = {}) {
  const values = (process.env[name] ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  for (const value of values) {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol) || url.pathname !== "/" || url.search || url.hash) {
        errors.push(`${name} entries must be origin-only HTTP or HTTPS URLs.`);
      }
      if (https && url.protocol !== "https:") errors.push(`${name} entries must use HTTPS.`);
    } catch {
      errors.push(`${name} contains an invalid origin: ${value}`);
    }
  }
}

function validProviderHosts() {
  const values = (process.env.INSIDEER_PROVIDER_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  for (const value of values) {
    if (value.includes("://") || value.includes("/") || value.includes("*") || value.includes("@")) {
      errors.push("INSIDEER_PROVIDER_ALLOWED_HOSTS must contain exact hostnames only.");
      continue;
    }
    try {
      const parsed = new URL(`https://${value}`);
      if (!parsed.hostname || parsed.hostname !== value.toLowerCase()) {
        errors.push(`Invalid provider hostname: ${value}`);
      }
    } catch {
      errors.push(`Invalid provider hostname: ${value}`);
    }
  }
}

function validExactHostList(name, { requiredInStrict = false } = {}) {
  const values = (process.env[name] ?? "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  if (strict && requiredInStrict && values.length === 0) errors.push(`${name} is required.`);
  for (const value of values) {
    if (value.includes("://") || value.includes("/") || value.includes("*") || value.includes("@") || /:\d+$/u.test(value)) {
      errors.push(`${name} must contain exact hostnames only.`);
      continue;
    }
    try {
      const parsed = new URL(`https://${value}`);
      if (!parsed.hostname || parsed.hostname !== value) errors.push(`${name} contains an invalid hostname: ${value}`);
    } catch { errors.push(`${name} contains an invalid hostname: ${value}`); }
  }
}

if (migrationOnly) {
  required("DATABASE_URL");
  const ownerUrl = process.env.DATABASE_URL?.trim();
  if (ownerUrl) {
    try {
      const parsed = new URL(ownerUrl);
      if (!parsed.username) errors.push("DATABASE_URL must include the migration/owner database principal.");
      if (!parsed.protocol.startsWith("postgres")) errors.push("DATABASE_URL must be a PostgreSQL connection URL.");
    } catch { errors.push("DATABASE_URL must be a valid PostgreSQL connection URL."); }
  }
  if (errors.length) {
    console.error("Migration configuration failed:");
    errors.forEach((message) => console.error(`  ✗ ${message}`));
    process.exit(1);
  }
  console.log("Migration configuration passed.");
  process.exit(0);
}

const strictTls = strict && environmentProfile?.tlsRequired === true;
const allowLoopbackHttp = environmentName === "development" || environmentName === "qualification";
validUrl("APP_ORIGIN", { https: strictTls, originOnly: true, allowLoopbackHttp });
validUrl("INTERNAL_API_ORIGIN", { https: strictTls, originOnly: true, allowLoopbackHttp });
validUrl("NEXT_PUBLIC_API_BASE_URL", { https: strict });
validUrl("INSIDEER_IDENTITY_API_URL", { https: strict });
validUrl("INSIDEER_DEVICE_API_URL", { https: strict });
validUrl("OIDC_ISSUER_URL", { https: strict, originOnly: false });
validUrl("OIDC_REDIRECT_URI", { https: strictTls, originOnly: false, allowLoopbackHttp });
validUrl("INSIDEER_EYE_PUBLIC_BASE_URL", { https: strictTls, originOnly: true, allowLoopbackHttp });
validOriginList("INSIDEER_ALLOWED_ORIGINS", { https: strict });
validProviderHosts();
validExactHostList("OIDC_PROVIDER_ALLOWED_HOSTS");

function oidcPrefix(connectionKey) {
  const key = String(connectionKey || "default").trim().toUpperCase().replace(/[^A-Z0-9]+/gu, "_");
  return key && key !== "DEFAULT" ? `OIDC_${key}_` : "OIDC_";
}

function tenantHasBreakGlassAccount(scope) {
  if (process.env.LOCAL_AUTH_BREAK_GLASS_ENABLED !== "true") return false;
  try {
    const accounts = JSON.parse(process.env.LOCAL_AUTH_ACCOUNTS_JSON || "[]");
    return Array.isArray(accounts) && accounts.some((account) =>
      account?.disabled === false
      && account?.user?.tenantId === scope.tenantId
      && account?.user?.organizationId === scope.organizationId
      && account?.user?.environmentId === scope.environmentId
    );
  } catch {
    return false;
  }
}

function validateTenantAuthRegistry() {
  const raw = process.env.AUTH_TENANT_REGISTRY_JSON?.trim();
  if (!raw) return [];
  try {
    const registry = JSON.parse(raw);
    if (!Array.isArray(registry) || registry.length === 0) {
      errors.push("AUTH_TENANT_REGISTRY_JSON must be a non-empty JSON array.");
      return [];
    }
    const keys = new Set(), hosts = new Set(), scopes = new Set();
    const validRoles = new Set(["super_admin", "it_admin", "soc_analyst", "it_operator", "employee"]);
    for (const [index, entry] of registry.entries()) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        errors.push(`AUTH_TENANT_REGISTRY_JSON[${index}] must be an object.`);
        continue;
      }
      for (const field of ["key", "displayName", "tenantId", "organizationId", "environmentId"]) {
        if (typeof entry[field] !== "string" || !entry[field].trim()) errors.push(`AUTH_TENANT_REGISTRY_JSON[${index}].${field} is required.`);
      }
      const key = String(entry.key || "").trim().toLowerCase();
      if (key && !/^[a-z0-9][a-z0-9_-]{0,63}$/u.test(key)) errors.push(`AUTH_TENANT_REGISTRY_JSON[${index}].key is invalid.`);
      if (keys.has(key)) errors.push(`AUTH_TENANT_REGISTRY_JSON contains duplicate key ${key}.`); else keys.add(key);
      const scope = `${entry.tenantId}|${entry.organizationId}|${entry.environmentId}`;
      if (scopes.has(scope)) errors.push(`AUTH_TENANT_REGISTRY_JSON contains duplicate scope for ${key}.`); else scopes.add(scope);
      if (!Array.isArray(entry.hostnames) || entry.hostnames.length === 0) errors.push(`AUTH_TENANT_REGISTRY_JSON[${index}].hostnames must be a non-empty array.`);
      else for (const rawHost of entry.hostnames) {
        const host = String(rawHost || "").trim().toLowerCase();
        if (!host || host.includes("://") || host.includes("/") || host.includes("*") || host.includes("@") || /:\d+$/u.test(host)) errors.push(`Tenant ${key} hostname must be an exact hostname without scheme, wildcard, path, or port: ${host || "<blank>"}.`);
        if (hosts.has(host)) errors.push(`Tenant hostname ${host} is assigned more than once.`); else hosts.add(host);
      }
      if (entry.publicOrigin) {
        try {
          const origin = new URL(String(entry.publicOrigin));
          const loopback = origin.protocol === "http:" && isLoopbackHostname(origin.hostname);
          if (strict && origin.protocol !== "https:" && !loopback) errors.push(`Tenant ${key} publicOrigin must use HTTPS.`);
          if (origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) errors.push(`Tenant ${key} publicOrigin must be origin-only and contain no credentials.`);
          if (Array.isArray(entry.hostnames) && !entry.hostnames.map((v) => String(v).toLowerCase()).includes(origin.hostname.toLowerCase())) errors.push(`Tenant ${key} publicOrigin hostname must be listed in hostnames.`);
        } catch { errors.push(`Tenant ${key} publicOrigin must be an absolute URL.`); }
      }
      if (entry.registrationAllowedEmailDomains !== undefined && !Array.isArray(entry.registrationAllowedEmailDomains)) errors.push(`Tenant ${key} registrationAllowedEmailDomains must be an array.`);

      const prefix = oidcPrefix(entry.oidcConnectionKey || key);
      const localAuthority = tenantHasBreakGlassAccount(entry);
      const explicitRedirect = process.env[`${prefix}REDIRECT_URI`]?.trim();
      if (strict && !entry.publicOrigin && !explicitRedirect) errors.push(`Tenant ${key} requires publicOrigin or ${prefix}REDIRECT_URI in production.`);
      if (explicitRedirect) {
        try {
          const redirect = new URL(explicitRedirect);
          const loopback = redirect.protocol === "http:" && isLoopbackHostname(redirect.hostname);
          if (strict && redirect.protocol !== "https:" && !loopback) errors.push(`${prefix}REDIRECT_URI must use HTTPS.`);
        } catch { errors.push(`${prefix}REDIRECT_URI must be a valid URL.`); }
      }
      const issuer = process.env[`${prefix}ISSUER_URL`]?.trim();
      const clientId = process.env[`${prefix}CLIENT_ID`]?.trim();
      if (strict && !localAuthority && (!issuer || !clientId)) errors.push(`Tenant ${key} requires ${prefix}ISSUER_URL and ${prefix}CLIENT_ID, or an active scope-matched break-glass account, in production.`);
      const providerHostsName = `${prefix}PROVIDER_ALLOWED_HOSTS`;
      const providerHosts = process.env[providerHostsName]?.trim() || process.env.OIDC_PROVIDER_ALLOWED_HOSTS?.trim();
      if (strict && !localAuthority && !providerHosts) errors.push(`Tenant ${key} requires ${providerHostsName} or OIDC_PROVIDER_ALLOWED_HOSTS when OIDC is its authentication authority.`);
      if (process.env[providerHostsName]?.trim()) validExactHostList(providerHostsName);
      const signingAlgorithms = (process.env[`${prefix}SIGNING_ALGORITHMS`] || "RS256,PS256,ES256").split(",").map((value) => value.trim()).filter(Boolean);
      if (!signingAlgorithms.length || signingAlgorithms.some((value) => !["RS256","PS256","ES256"].includes(value))) errors.push(`${prefix}SIGNING_ALGORITHMS must contain only RS256, PS256, or ES256.`);
      if (issuer) {
        try {
          const url = new URL(issuer);
          if (strict && url.protocol !== "https:" && !isLoopbackHostname(url.hostname)) errors.push(`${prefix}ISSUER_URL must use HTTPS.`);
        } catch { errors.push(`${prefix}ISSUER_URL must be a valid URL.`); }
        const method = process.env[`${prefix}CLIENT_AUTH_METHOD`]?.trim() || "client_secret_basic";
        if (!["client_secret_basic", "client_secret_post", "none"].includes(method)) errors.push(`${prefix}CLIENT_AUTH_METHOD is invalid.`);
        if (strict && method === "none") errors.push(`${prefix}CLIENT_AUTH_METHOD=none is not allowed in production.`);
        if (method !== "none" && !process.env[`${prefix}CLIENT_SECRET`]?.trim()) errors.push(`${prefix}CLIENT_SECRET is required for ${method}.`);
        const defaultRole = process.env[`${prefix}DEFAULT_ROLE`]?.trim() || "employee";
        if (!validRoles.has(defaultRole)) errors.push(`${prefix}DEFAULT_ROLE is invalid.`);
        const syncMode = process.env[`${prefix}ROLE_SYNC_MODE`]?.trim() || "login";
        if (!["login", "preserve"].includes(syncMode)) errors.push(`${prefix}ROLE_SYNC_MODE must be login or preserve.`);
        try {
          const roleMap = JSON.parse(process.env[`${prefix}ROLE_MAP_JSON`] || "{}");
          if (!roleMap || typeof roleMap !== "object" || Array.isArray(roleMap)) errors.push(`${prefix}ROLE_MAP_JSON must be a JSON object.`);
          else for (const [group, role] of Object.entries(roleMap)) if (!group.trim() || !validRoles.has(String(role))) errors.push(`${prefix}ROLE_MAP_JSON contains an invalid mapping for ${group || "<blank>"}.`);
        } catch { errors.push(`${prefix}ROLE_MAP_JSON must contain valid JSON.`); }
      }
    }
    const defaultKey = process.env.AUTH_DEFAULT_TENANT_KEY?.trim().toLowerCase();
    if (defaultKey && !keys.has(defaultKey)) errors.push("AUTH_DEFAULT_TENANT_KEY must match a configured tenant key.");
    return registry;
  } catch {
    errors.push("AUTH_TENANT_REGISTRY_JSON must contain valid JSON.");
    return [];
  }
}

const tenantAuthRegistry = validateTenantAuthRegistry();

if (process.env.HUNT_SCHEDULER_TOKEN?.trim()) {
  warnings.push("HUNT_SCHEDULER_TOKEN is deprecated; migrate to PLATFORM_SCHEDULER_TOKEN.");
}

if (strict) {
  for (const name of ["APP_ORIGIN", "INTERNAL_API_ORIGIN", "AUTH_SECRET", "DATABASE_RUNTIME_URL", "DATABASE_SCHEDULER_URL", "PLATFORM_INSTANCE_ID"]) required(name);
  if (process.env.DATABASE_URL?.trim()) errors.push("DATABASE_URL is an owner/migration credential and must not be exposed to the production web runtime.");
  if (process.env.ALLOW_DEVELOPMENT_COLLECTOR !== "false") errors.push("ALLOW_DEVELOPMENT_COLLECTOR must be false in strict configuration.");
  if (process.env.DEVELOPMENT_COLLECTOR_TOKEN?.trim()) errors.push("DEVELOPMENT_COLLECTOR_TOKEN must be unset in strict configuration.");
  if (process.env.DETECTION_EFFICACY_HARNESS_TOKEN?.trim() && environmentName !== "qualification") errors.push("DETECTION_EFFICACY_HARNESS_TOKEN is allowed only in qualification.");
  if (process.env.TRUST_PROXY === "true") {
    required("TRUST_PROXY_SHARED_SECRET");
    if ((process.env.TRUST_PROXY_SHARED_SECRET?.trim().length ?? 0) < 32) errors.push("TRUST_PROXY_SHARED_SECRET must contain at least 32 characters.");
    if (process.env.TRUST_PROXY_NETWORK_BOUNDARY !== "enforced") errors.push("TRUST_PROXY_NETWORK_BOUNDARY must be 'enforced' when TRUST_PROXY=true; the application cannot itself prove ingress/firewall isolation.");
  }
  if ((process.env.AUTH_SECRET?.trim().length ?? 0) < 32) errors.push("AUTH_SECRET must contain at least 32 characters.");
  for (const name of ["PLATFORM_SCHEDULER_TOKEN", "GA_HARNESS_TOKEN"]) {
    const value = process.env[name]?.trim();
    if (value && value.length < 24) errors.push(`${name} must contain at least 24 characters when configured.`);
  }
  if (process.env.PERSISTENCE_MODE !== "postgres") errors.push("PERSISTENCE_MODE must be postgres.");
  if (!["legacy", "shadow", "target"].includes((process.env.IAM_AUTHORIZATION_MODE || "legacy").toLowerCase())) {
    errors.push("IAM_AUTHORIZATION_MODE must be legacy, shadow, or target.");
  }
  try {
    const appOrigin = new URL(process.env.APP_ORIGIN ?? "");
    if (appOrigin.protocol === "https:" && process.env.SESSION_COOKIE_SECURE !== "true") {
      errors.push("SESSION_COOKIE_SECURE must be true when APP_ORIGIN uses HTTPS.");
    }
    if (appOrigin.protocol === "http:" && isLoopbackHostname(appOrigin.hostname) && process.env.SESSION_COOKIE_SECURE !== "false") {
      errors.push("SESSION_COOKIE_SECURE must be false for the loopback-only HTTP deployment.");
    }
  } catch {
    // APP_ORIGIN validation already reports the malformed or missing value.
  }
  const breakGlass = process.env.LOCAL_AUTH_BREAK_GLASS_ENABLED === "true";
  if (tenantAuthRegistry.length === 0) {
    if (!process.env.OIDC_ISSUER_URL && !(breakGlass && process.env.LOCAL_AUTH_ACCOUNTS_JSON)) {
      errors.push("Configure AUTH_TENANT_REGISTRY_JSON with tenant OIDC connections, or configure legacy OIDC_ISSUER_URL for single-tenant compatibility.");
    }
    if (process.env.OIDC_ISSUER_URL) {
      required("OIDC_CLIENT_ID");
      const clientMethod = process.env.OIDC_CLIENT_AUTH_METHOD?.trim() || "client_secret_basic";
      if (!["client_secret_basic", "client_secret_post"].includes(clientMethod)) errors.push("OIDC_CLIENT_AUTH_METHOD must use server-side client_secret_basic or client_secret_post in production.");
      required("OIDC_CLIENT_SECRET");
      validExactHostList("OIDC_PROVIDER_ALLOWED_HOSTS", { requiredInStrict: true });
      const algorithms = (process.env.OIDC_SIGNING_ALGORITHMS || "RS256,PS256,ES256").split(",").map((value) => value.trim()).filter(Boolean);
      if (!algorithms.length || algorithms.some((value) => !["RS256","PS256","ES256"].includes(value))) errors.push("OIDC_SIGNING_ALGORITHMS must contain only RS256, PS256, or ES256.");
    }
  }
  if (process.env.LOCAL_AUTH_ACCOUNTS_JSON) {
    if (process.env.LOCAL_AUTH_BREAK_GLASS_ENABLED !== "true") warnings.push("LOCAL_AUTH_ACCOUNTS_JSON is configured but break-glass local login is disabled.");
    try {
      const accounts = JSON.parse(process.env.LOCAL_AUTH_ACCOUNTS_JSON);
      if (!Array.isArray(accounts) || accounts.length === 0) {
        errors.push("LOCAL_AUTH_ACCOUNTS_JSON must be a non-empty JSON array.");
      } else {
        if (accounts.length > 2) errors.push("Break-glass local accounts are limited to at most two principals.");
        const validRoles = new Set(["super_admin", "it_admin", "soc_analyst", "it_operator", "employee"]);
        const configuredScopes = new Set(
          tenantAuthRegistry.length
            ? tenantAuthRegistry.map((entry) => `${entry.tenantId}|${entry.organizationId}|${entry.environmentId}`)
            : ["tenant_insideer_demo|org_finco_demo|env_production"],
        );
        for (const [index, account] of accounts.entries()) {
          const user = account?.user;
          if (!user || typeof user !== "object") errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}].user is required.`);
          else {
            for (const field of ["id", "name", "email", "role", "roleLabel", "initials", "department", "tenantId", "organizationId", "environmentId"]) {
              if (typeof user[field] !== "string" || !user[field].trim()) errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}].user.${field} is required.`);
            }
            if (typeof user.email === "string" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(user.email)) errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}].user.email is invalid.`);
            if (typeof user.role === "string" && !validRoles.has(user.role)) errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}].user.role is invalid.`);
            const scope = `${user.tenantId}|${user.organizationId}|${user.environmentId}`;
            if (account?.disabled === false && !configuredScopes.has(scope)) {
              errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}] does not match any configured authentication tenant scope.`);
            }
          }
          if (typeof account?.passwordHash !== "string" || !/^scrypt(?:\$|:)[0-9a-f]+(?:\$|:)[0-9a-f]+$/iu.test(account.passwordHash)) {
            errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}].passwordHash is invalid.`);
          }
          if (typeof account?.disabled !== "boolean") errors.push(`LOCAL_AUTH_ACCOUNTS_JSON[${index}].disabled must be boolean.`);
        }
      }
    } catch {
      errors.push("LOCAL_AUTH_ACCOUNTS_JSON must contain valid JSON.");
    }
  }

  if ((process.env.DATABASE_RLS_MODE ?? "enforced-all") !== "enforced-all") {
    errors.push("DATABASE_RLS_MODE must be enforced-all for 0.63 Enterprise Security Closure.");
  }
  try {
    const runtimeUrl = new URL(process.env.DATABASE_RUNTIME_URL ?? "");
    const schedulerUrl = new URL(process.env.DATABASE_SCHEDULER_URL ?? "");
    if (runtimeUrl.toString() === schedulerUrl.toString()) errors.push("DATABASE_SCHEDULER_URL must use a dedicated routing-only role distinct from runtime.");
    if (!runtimeUrl.username) errors.push("DATABASE_RUNTIME_URL must include a runtime database role.");
    if (!schedulerUrl.username) errors.push("DATABASE_SCHEDULER_URL must include the dedicated scheduler database role.");
    if (runtimeUrl.username === schedulerUrl.username) errors.push("Runtime and scheduler database roles must be different principals.");
    if (process.env.DATABASE_READ_URL?.trim()) {
      const readUrl = new URL(process.env.DATABASE_READ_URL);
      if (!readUrl.username) errors.push("DATABASE_READ_URL must include a database principal.");
    }
  } catch {
    errors.push("DATABASE_RUNTIME_URL, DATABASE_SCHEDULER_URL, and optional DATABASE_READ_URL must be valid PostgreSQL connection URLs.");
  }

  const topology = process.env.DEPLOYMENT_TOPOLOGY?.trim() || "single-node";
  if (!["single-node", "external-ha"].includes(topology)) errors.push("DEPLOYMENT_TOPOLOGY must be single-node or external-ha.");
  const platformInstances = Number(process.env.PLATFORM_INSTANCE_COUNT || "1");
  if (!Number.isInteger(platformInstances) || platformInstances < 1 || platformInstances > 1000) errors.push("PLATFORM_INSTANCE_COUNT must be an integer between 1 and 1000 and is used only for pool budgeting, not HA truth.");
  if (topology === "single-node") {
    if (process.env.DATABASE_HA_EXPECT_REPLICA === "true") errors.push("Single-node deployment must not claim DATABASE_HA_EXPECT_REPLICA=true.");
  } else {
    if (!process.env.DATABASE_READ_URL?.trim()) errors.push("external-ha requires DATABASE_READ_URL.");
    if (process.env.DATABASE_HA_EXPECT_REPLICA !== "true") errors.push("external-ha requires DATABASE_HA_EXPECT_REPLICA=true.");
    required("PLATFORM_HA_REFERENCE");
  }

  if (process.env.BACKUP_ENCRYPTION_REQUIRED !== "true") errors.push("BACKUP_ENCRYPTION_REQUIRED must be true for Enterprise Security Closure.");
  required("BACKUP_KMS_KEY_ID");
  const backupKey = process.env.BACKUP_DATA_KEY_BASE64?.trim();
  if (!backupKey) errors.push("BACKUP_DATA_KEY_BASE64 must be injected by the configured key provider.");
  else {
    try { if (Buffer.from(backupKey, "base64").length !== 32) errors.push("BACKUP_DATA_KEY_BASE64 must decode to exactly 32 bytes."); }
    catch { errors.push("BACKUP_DATA_KEY_BASE64 must be valid base64."); }
  }
  const backupProvider = process.env.BACKUP_KEY_PROVIDER?.trim();
  const appOriginForKeyPolicy = (() => { try { return new URL(process.env.APP_ORIGIN ?? ""); } catch { return null; } })();
  const localLoopback = Boolean(appOriginForKeyPolicy && isLoopbackHostname(appOriginForKeyPolicy.hostname));
  if (!backupProvider) errors.push("BACKUP_KEY_PROVIDER is required.");
  else if (backupProvider === "environment-dev") {
    if (!(localLoopback && topology === "single-node")) errors.push("BACKUP_KEY_PROVIDER=environment-dev is allowed only for the bundled loopback single-node deployment.");
  } else if (!["external-kms", "secret-manager"].includes(backupProvider)) errors.push("BACKUP_KEY_PROVIDER must be external-kms, secret-manager, or environment-dev for local loopback only.");

  required("DATA_AT_REST_PROVIDER");
  required("DATA_AT_REST_REFERENCE");
  const rotationDays = Number(process.env.SECRET_ROTATION_POLICY_DAYS || "90");
  if (!Number.isInteger(rotationDays) || rotationDays < 1 || rotationDays > 365) errors.push("SECRET_ROTATION_POLICY_DAYS must be between 1 and 365.");
  if (process.env.AUDIT_IMMUTABLE_TARGET_URI?.trim() && !process.env.AUDIT_IMMUTABLE_EXPORT_TOKEN?.trim()) errors.push("AUDIT_IMMUTABLE_TARGET_URI requires AUDIT_IMMUTABLE_EXPORT_TOKEN for provider-confirmed immutable delivery.");

  if (breakGlass) {
    if (process.env.BREAK_GLASS_REQUIRE_REASON !== "true") errors.push("Break-glass access requires BREAK_GLASS_REQUIRE_REASON=true in production.");
    const minutes = Number(process.env.BREAK_GLASS_MAX_SESSION_MINUTES || "30");
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 60) errors.push("BREAK_GLASS_MAX_SESSION_MINUTES must be between 5 and 60.");
  }

  const sessionIdleMinutes = Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES || "30");
  if (!Number.isInteger(sessionIdleMinutes) || sessionIdleMinutes < 5 || sessionIdleMinutes > 1440) errors.push("SESSION_IDLE_TIMEOUT_MINUTES must be between 5 and 1440.");
  const rememberedIdleMinutes = Number(process.env.SESSION_REMEMBERED_IDLE_TIMEOUT_MINUTES || "480");
  if (!Number.isInteger(rememberedIdleMinutes) || rememberedIdleMinutes < 5 || rememberedIdleMinutes > 20160) errors.push("SESSION_REMEMBERED_IDLE_TIMEOUT_MINUTES must be between 5 and 20160.");
  const sessionTouchSeconds = Number(process.env.SESSION_TOUCH_INTERVAL_SECONDS || "300");
  if (!Number.isInteger(sessionTouchSeconds) || sessionTouchSeconds < 30 || sessionTouchSeconds > 900) errors.push("SESSION_TOUCH_INTERVAL_SECONDS must be between 30 and 900.");
  if (Number.isInteger(sessionIdleMinutes) && Number.isInteger(sessionTouchSeconds) && sessionTouchSeconds >= sessionIdleMinutes * 60) errors.push("SESSION_TOUCH_INTERVAL_SECONDS must be shorter than the normal idle timeout.");

  for (const [name, fallback] of [["REMOTE_CONTROL_STEP_UP_MAX_AGE_SECONDS", 900], ["REMOTE_ELEVATION_STEP_UP_MAX_AGE_SECONDS", 300], ["REMOTE_IT_ACTION_STEP_UP_MAX_AGE_SECONDS", 900]]) {
    const value = Number(process.env[name] || String(fallback));
    if (!Number.isInteger(value) || value < 60 || value > 3600) errors.push(`${name} must be between 60 and 3600 seconds.`);
  }

  try {
    const validRoles = new Set(["super_admin", "it_admin", "soc_analyst", "it_operator", "employee"]);
    const defaultRole = process.env.OIDC_DEFAULT_ROLE?.trim() || "employee";
    if (!validRoles.has(defaultRole)) errors.push("OIDC_DEFAULT_ROLE is invalid.");
    const roleSyncMode = process.env.OIDC_ROLE_SYNC_MODE?.trim() || "login";
    if (!["login", "preserve"].includes(roleSyncMode)) errors.push("OIDC_ROLE_SYNC_MODE must be login or preserve.");
    const roleMap = JSON.parse(process.env.OIDC_ROLE_MAP_JSON || "{}");
    if (!roleMap || typeof roleMap !== "object" || Array.isArray(roleMap)) {
      errors.push("OIDC_ROLE_MAP_JSON must be a JSON object.");
    } else {
      for (const [group, role] of Object.entries(roleMap)) {
        if (!group.trim() || !validRoles.has(String(role))) errors.push(`OIDC_ROLE_MAP_JSON contains an invalid mapping for ${group || "<blank>"}.`);
      }
    }
  } catch {
    errors.push("OIDC_ROLE_MAP_JSON must contain valid JSON.");
  }
  try {
    const tokens = JSON.parse(process.env.SCIM_TOKENS_JSON || "[]");
    if (!Array.isArray(tokens)) errors.push("SCIM_TOKENS_JSON must be an array.");
    else {
      const tokenIds = new Set();
      const tokenDigests = new Set();
      for (const [index, token] of tokens.entries()) {
        if (!token || typeof token !== "object" || !/^[0-9a-f]{64}$/iu.test(String(token.sha256 || ""))) {
          errors.push(`SCIM_TOKENS_JSON[${index}].sha256 must be a SHA-256 hex digest.`);
        }
        if ("token" in (token ?? {}) || "secret" in (token ?? {})) {
          errors.push(`SCIM_TOKENS_JSON[${index}] must not contain plaintext token/secret fields.`);
        }
        for (const field of ["id", "tenantId", "organizationId", "environmentId"]) {
          if (!String(token?.[field] || "").trim()) errors.push(`SCIM_TOKENS_JSON[${index}].${field} is required.`);
        }
        const tokenId = String(token?.id || "");
        const digest = String(token?.sha256 || "").toLowerCase();
        if (tokenIds.has(tokenId)) errors.push(`SCIM_TOKENS_JSON contains duplicate id ${tokenId}.`);
        if (tokenDigests.has(digest)) errors.push("SCIM_TOKENS_JSON contains a duplicate token digest.");
        tokenIds.add(tokenId);
        tokenDigests.add(digest);
      }
    }
  } catch { errors.push("SCIM_TOKENS_JSON must contain valid JSON."); }

  const providerPairs = [
    ["INSIDEER_IDENTITY_PROVIDER", "INSIDEER_IDENTITY_API_URL"],
    ["INSIDEER_DEVICE_PROVIDER", "INSIDEER_DEVICE_API_URL"],
  ];
  const apiProviders = providerPairs.filter(([mode]) => process.env[mode] === "api");
  for (const [, urlName] of apiProviders) required(urlName);
  if (apiProviders.length && !process.env.INSIDEER_PROVIDER_ALLOWED_HOSTS?.trim()) {
    errors.push("INSIDEER_PROVIDER_ALLOWED_HOSTS is required for API providers in production.");
  }
} else {
  if (!process.env.APP_ORIGIN) warnings.push("APP_ORIGIN is unset; development request origin will be used.");
  if (!process.env.INTERNAL_API_ORIGIN) warnings.push("INTERNAL_API_ORIGIN is unset; development Host resolution will be used.");
}

if (errors.length) {
  console.error(strict ? "Production configuration failed:" : "Configuration failed:");
  errors.forEach((message) => console.error(`  ✗ ${message}`));
  if (strict) {
    console.error("\nFor the bundled local deployment, run .\SETUP-LIVE.ps1.");
    console.error("For remote deployment, create a production environment file and replace every REPLACE_* value.");
  }
  process.exit(1);
}

console.log(strict ? "Production configuration passed." : "Configuration shape passed.");
if (loadedEnvironmentFiles.length) {
  console.log(`Loaded environment files: ${loadedEnvironmentFiles.join(", ")}`);
}
warnings.forEach((message) => console.warn(`  ! ${message}`));
