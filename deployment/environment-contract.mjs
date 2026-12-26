const define = (names, classification, secret = false) =>
  names.map((name) => [name, { classification, secret }]);

export const environmentProfiles = Object.freeze({
  development: {
    tlsRequired: false,
    breakGlass: "local-explicit",
    qualificationFeatures: false,
    buildMode: "development",
  },
  qualification: {
    tlsRequired: false,
    breakGlass: "local-explicit",
    qualificationFeatures: true,
    buildMode: "production",
  },
  staging: {
    tlsRequired: true,
    breakGlass: "provisioned-only",
    qualificationFeatures: false,
    buildMode: "production",
  },
  production: {
    tlsRequired: true,
    breakGlass: "provisioned-only",
    qualificationFeatures: false,
    buildMode: "production",
  },
});

export const configurationVariables = Object.freeze(Object.fromEntries([
  ...define([
    "INSIDEER_ENVIRONMENT", "NEXT_PUBLIC_APP_NAME", "NEXT_PUBLIC_APP_ENV",
    "NEXT_PUBLIC_APP_VERSION", "APP_ORIGIN", "INTERNAL_API_ORIGIN",
    "NEXT_PUBLIC_API_BASE_URL", "INSIDEER_ALLOWED_ORIGINS", "TRUST_PROXY",
    "TRUST_PROXY_NETWORK_BOUNDARY", "SESSION_COOKIE_SECURE", "PERSISTENCE_MODE",
    "LOCAL_AUTH_BREAK_GLASS_ENABLED",
    "IAM_AUTHORIZATION_MODE", "DATABASE_SSL", "DATABASE_POOL_MAX",
    "DATABASE_POOL_BUDGET", "DATABASE_STATEMENT_TIMEOUT_MS", "DATABASE_LOCK_TIMEOUT_MS",
    "DATABASE_IDLE_TRANSACTION_TIMEOUT_MS", "DATABASE_CONNECT_TIMEOUT_SECONDS",
    "DATABASE_IDLE_CONNECTION_TIMEOUT_SECONDS", "DATABASE_CONNECTION_LIFETIME_SECONDS",
    "DATABASE_RLS_MODE", "DATABASE_HA_EXPECT_REPLICA", "DEPLOYMENT_TOPOLOGY",
    "PLATFORM_INSTANCE_COUNT", "PLATFORM_INSTANCE_ID",
    "PLATFORM_INSTANCE_HEARTBEAT_TTL_SECONDS", "PLATFORM_HA_REFERENCE",
    "PLATFORM_SCHEDULER_HEARTBEAT_URL", "TELEMETRY_RECOVERY_BACKLOG_DEGRADED",
    "BACKUP_RETENTION_DAYS",
    "BACKUP_ENCRYPTION_REQUIRED", "BACKUP_KEY_PROVIDER", "BACKUP_KMS_KEY_ID",
    "BACKUP_IMMUTABLE_TARGET_URI", "DATA_AT_REST_PROVIDER", "DATA_AT_REST_REFERENCE",
    "SECRET_ROTATION_POLICY_DAYS", "RETENTION_DESTRUCTIVE_EXECUTION_ENABLED",
    "AUDIT_IMMUTABLE_TARGET_URI", "BREAK_GLASS_REQUIRE_REASON",
    "BREAK_GLASS_MAX_SESSION_MINUTES", "SESSION_IDLE_TIMEOUT_MINUTES",
    "SESSION_REMEMBERED_IDLE_TIMEOUT_MINUTES", "SESSION_TOUCH_INTERVAL_SECONDS",
    "INSIDEER_PROVIDER_ALLOWED_HOSTS", "INSIDEER_IDENTITY_PROVIDER",
    "INSIDEER_IDENTITY_API_URL", "INSIDEER_DEVICE_PROVIDER", "INSIDEER_DEVICE_API_URL",
    "INSIDEER_AGENT_PROVIDER", "AGENT_CONTROL_PLANE_MODE", "AGENT_AUTH_MODE", "AGENT_PILOT_ROSTER",
    "AGENT_HEARTBEAT_HEALTHY_SECONDS", "AGENT_HEARTBEAT_OFFLINE_SECONDS",
    "AGENT_HEARTBEAT_INTERVAL_SECONDS", "AGENT_CREDENTIAL_TTL_DAYS",
    "AGENT_ENROLLMENT_DEFAULT_TTL_MINUTES", "AGENT_EVENT_BATCH_MAXIMUM",
    "AGENT_EVENT_BATCH_MAXIMUM_BYTES", "AGENT_COMMAND_POLL_INTERVAL_SECONDS",
    "AGENT_COMMAND_DELIVERY_LEASE_SECONDS", "AGENT_COMMAND_SIGNING_KEY_ID",
    "AGENT_POLICY_VERSION", "AGENT_LATEST_VERSION", "AGENT_LATEST_LINUX_VERSION", "INSIDEER_EYE_PUBLIC_BASE_URL",
    "EXPOSURE_PROVIDER_MODE", "NVD_API_BASE_URL", "CISA_KEV_JSON_URL",
    "EXPOSURE_CPE_MAP_JSON", "EXPOSURE_MAX_CPE_PER_SNAPSHOT",
    "ENDPOINT_REMEDIATION_PROVIDER_AUTH_MODE", "OTEL_SERVICE_NAME",
    "OTEL_EXPORTER_OTLP_ENDPOINT", "OTEL_TRACES_EXPORTER", "OTEL_METRICS_EXPORTER",
    "OTEL_LOGS_EXPORTER", "OTEL_SDK_DISABLED", "REMOTE_CONTROL_STEP_UP_MAX_AGE_SECONDS",
    "REMOTE_ELEVATION_STEP_UP_MAX_AGE_SECONDS", "REMOTE_IT_ACTION_STEP_UP_MAX_AGE_SECONDS",
    "OIDC_PROVIDER_LABEL", "OIDC_PROVIDER_ALLOWED_HOSTS", "OIDC_SIGNING_ALGORITHMS",
    "OIDC_ISSUER_URL", "OIDC_CLIENT_ID", "OIDC_CLIENT_AUTH_METHOD", "OIDC_REDIRECT_URI",
    "OIDC_SCOPES", "OIDC_GROUPS_CLAIM", "OIDC_DEFAULT_ROLE", "OIDC_ROLE_SYNC_MODE",
    "OIDC_ROLE_MAP_JSON", "OIDC_MFA_AMR_VALUES", "OIDC_MFA_ACR_VALUES",
    "OIDC_STEP_UP_ACR_VALUES", "OIDC_ALLOWED_EMAIL_DOMAINS",
    "OIDC_REQUIRE_EMAIL_VERIFIED", "AUTH_TENANT_REGISTRY_JSON", "AUTH_DEFAULT_TENANT_KEY",
    "AUTH_TENANT_DISPLAY_NAME", "REGISTRATION_ALLOWED_EMAIL_DOMAINS",
    "SCIM_TOKENS_JSON", "APPROVED_CLOUD_DOMAINS", "EPSS_API_URL",
  ], "runtime"),
  ...define([
    "AUTH_SECRET", "TRUST_PROXY_SHARED_SECRET", "TRUST_PROXY_PREVIOUS_SHARED_SECRET",
    "TRUST_PROXY_PREVIOUS_SECRET_EXPIRES_AT", "LOCAL_AUTH_ACCOUNTS_JSON",
    "OIDC_CLIENT_SECRET", "DATABASE_RUNTIME_URL", "DATABASE_SCHEDULER_URL",
    "DATABASE_READ_URL", "DATABASE_PROVIDER_ADMIN_URL", "BACKUP_DATA_KEY_BASE64",
    "AUDIT_IMMUTABLE_EXPORT_TOKEN", "INSIDEER_IDENTITY_API_TOKEN",
    "INSIDEER_DEVICE_API_TOKEN", "AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64",
    "NVD_API_KEY", "PLATFORM_SCHEDULER_TOKEN", "GA_HARNESS_TOKEN",
  ], "secret", true),
  ...define(["DATABASE_URL", "DATABASE_RUNTIME_PASSWORD", "DATABASE_SCHEDULER_PASSWORD", "DATABASE_PROVIDER_ADMIN_PASSWORD"], "migration-secret", true),
  ...define([
    "ALLOW_DEVELOPMENT_COLLECTOR", "DEVELOPMENT_COLLECTOR_TOKEN",
    "COLLECTOR_REGISTRATIONS_JSON", "INSIDEER_EYE_DATA_DIR",
  ], "development-only", true),
  ...define([
    "A2D1_AGENT_ROOT", "A2D1_REQUIRE_AGENT_SOURCE", "A2D2_AGENT_ROOT",
    "A2D2_REQUIRE_AGENT_SOURCE", "DETECTION_EFFICACY_HARNESS_TOKEN",
    "FLEET_LAB_AUTH_MODE", "FLEET_LAB_BASE_URL", "FLEET_LAB_DATABASE_URL",
    "FLEET_LAB_ENVIRONMENT_ID", "FLEET_LAB_NON_PROD_CONFIRM",
    "FLEET_LAB_ORGANIZATION_ID", "FLEET_LAB_PROXY_SECRET", "FLEET_LAB_TENANT_ID",
    "IAM_B1_TARGET_BASE_URL", "IAM_C_BROWSER_USER_ID", "MODERN_EVIDENCE_QA_BASE_URL",
    "MODERN_EVIDENCE_QA_DATABASE_URL", "P0_AGENT_ID", "P0_STRICT_EVIDENCE",
    "R10_REGENERATE_LOCKFILE", "TEST_DATABASE_OWNER_URL", "TEST_DATABASE_RUNTIME_URL",
    "VISUAL_QA_FIXTURES_ENABLED",
  ], "qualification-only", true),
  ...define([
    "CI", "HOSTNAME", "NODE_ENV", "PORT", "INSIDEER_STRICT_CONFIG",
    "HUNT_SCHEDULER_URL", "INTEGRATION_SCHEDULER_URL",
    "TELEMETRY_RECOVERY_SCHEDULER_URL",
  ], "host-runtime"),
  ...define(["HUNT_SCHEDULER_TOKEN", "OIDC_ALLOWED_ALGORITHMS"], "deprecated-compatibility", true),
]));

const dangerousPrefixes = [
  "AGENT_", "AUTH_", "BACKUP_", "BREAK_GLASS_", "DATABASE_", "DETECTION_",
  "DEVELOPMENT_", "ENDPOINT_", "EXPOSURE_", "INSIDEER_", "LOCAL_AUTH_",
  "OIDC_", "PLATFORM_", "RETENTION_", "SCIM_", "SESSION_", "TRUST_PROXY_",
];

const oidcDynamic = /^OIDC_[A-Z0-9]+(?:_[A-Z0-9]+)*_(?:PROVIDER_LABEL|PROVIDER_ALLOWED_HOSTS|SIGNING_ALGORITHMS|ISSUER_URL|CLIENT_ID|CLIENT_SECRET|CLIENT_AUTH_METHOD|REDIRECT_URI|SCOPES|GROUPS_CLAIM|DEFAULT_ROLE|ROLE_SYNC_MODE|ROLE_MAP_JSON|MFA_AMR_VALUES|MFA_ACR_VALUES|STEP_UP_ACR_VALUES|ALLOWED_EMAIL_DOMAINS|REQUIRE_EMAIL_VERIFIED)$/u;

export function validateEnvironmentBoundary(environment, { strict = false, migrationOnly = false } = {}) {
  const errors = [];
  const name = environment.INSIDEER_ENVIRONMENT?.trim();
  const profile = name ? environmentProfiles[name] : undefined;
  if (strict && !name) errors.push("INSIDEER_ENVIRONMENT is required for strict configuration.");
  if (name && !profile) errors.push("INSIDEER_ENVIRONMENT must be development, qualification, staging, or production.");
  if (!profile) return errors;

  if (profile.buildMode === "production" && environment.NODE_ENV !== "production") {
    errors.push(`${name} requires NODE_ENV=production.`);
  }
  if (!migrationOnly && environment.DATABASE_PROVIDER_ADMIN_PASSWORD?.trim()) {
    errors.push("DATABASE_PROVIDER_ADMIN_PASSWORD is only accepted during database role bootstrap.");
  }
  if (!migrationOnly && environment.NEXT_PUBLIC_APP_ENV !== name) {
    errors.push(`NEXT_PUBLIC_APP_ENV must equal INSIDEER_ENVIRONMENT (${name}).`);
  }

  if (!profile.qualificationFeatures) {
    for (const [key, descriptor] of Object.entries(configurationVariables)) {
      if (descriptor.classification === "qualification-only" && environment[key]?.trim()) {
        errors.push(`${key} is qualification-only and must be unset in ${name}.`);
      }
    }
  }
  if (name === "staging" || name === "production") {
    for (const [key, descriptor] of Object.entries(configurationVariables)) {
      if (descriptor.classification === "development-only" && environment[key]?.trim() && environment[key] !== "false") {
        errors.push(`${key} is development-only and must be unset in ${name}.`);
      }
    }
  }

  for (const key of Object.keys(environment)) {
    const dangerous = dangerousPrefixes.some((prefix) => key.startsWith(prefix));
    if (dangerous && !configurationVariables[key] && !oidcDynamic.test(key)) {
      errors.push(`${key} is an unknown product-scoped configuration variable.`);
    }
  }
  return errors;
}
