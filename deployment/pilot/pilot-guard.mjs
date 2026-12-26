import { approvedWindowsHost } from "../../src/lib/agents/monitoring-pilot.ts";
const e = process.env;
function requireSetting(ok, name) {
  if (!ok) throw Error("Check pilot setting " + name);
}
requireSetting(e.NODE_ENV === "production" && !e.DATABASE_URL && !e.DATABASE_PROVIDER_ADMIN_URL, "runtime identity");
requireSetting(e.PLATFORM_SCHEDULER_TOKEN?.length >= 32, "scheduler token");
requireSetting(e.BEHAVIOR_INFERENCE_ENABLED === "0" && e.BEHAVIOR_AUTO_PREPARE_ENABLED === "0", "no model execution");
if (process.argv[2] === "scheduler") {
  requireSetting(!e.DATABASE_RUNTIME_URL && !e.AUTH_SECRET && !e.TRUST_PROXY_SHARED_SECRET, "dedicated scheduler settings");
  for (const key of ["PLATFORM_SCHEDULER_HEARTBEAT_URL","HUNT_SCHEDULER_URL","INTEGRATION_SCHEDULER_URL","TELEMETRY_RECOVERY_SCHEDULER_URL"]) {
    requireSetting(new URL(e[key]).origin === "http://127.0.0.1:3162", key);
  }
} else {
  requireSetting(e.INSIDEER_ENVIRONMENT === "production" && e.DATABASE_SSL === "verify-full" && e.DATABASE_RLS_MODE === "enforced-all", "database isolation");
  requireSetting(e.TRUST_PROXY === "true" && e.AGENT_AUTH_MODE === "mtls-proxy" && e.AGENT_CONTROL_PLANE_MODE === "postgres", "trusted mTLS ingress");
  requireSetting(e.INSIDEER_EYE_PUBLIC_BASE_URL && new URL(e.INSIDEER_EYE_PUBLIC_BASE_URL).origin !== new URL(e.APP_ORIGIN).origin, "separate Agent origin");
  requireSetting(!e.AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64 && e.ENDPOINT_REMEDIATION_PROVIDER_AUTH_MODE === "disabled", "no response authority");
  const roster=e.AGENT_PILOT_ROSTER || "";
  requireSetting(approvedWindowsHost(roster, roster.split(",")[0].split("=")[1]?.trim().toLowerCase()), "one to ten unique computer names and certificate fingerprints");
  requireSetting(new Set([e.AUTH_SECRET,e.TRUST_PROXY_SHARED_SECRET,e.PLATFORM_SCHEDULER_TOKEN]).size===3, "distinct credentials");
}
