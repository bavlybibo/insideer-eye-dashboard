import process from "node:process";

// Compatibility only: HUNT_SCHEDULER_TOKEN is accepted for upgraded deployments; PLATFORM_SCHEDULER_TOKEN is canonical.
const token = process.env.PLATFORM_SCHEDULER_TOKEN?.trim() || process.env.HUNT_SCHEDULER_TOKEN?.trim() || "";
const huntEndpoint = process.env.HUNT_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/hunts/scheduled/run";
const integrationEndpoint = process.env.INTEGRATION_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/integrations/scheduled/run";
const telemetryRecoveryEndpoint = process.env.TELEMETRY_RECOVERY_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/telemetry/recovery/run";
const intervalMs = 60_000;
let running = false;
let warnedDisabled = false;

function log(message) { console.log(`[INSIDEER EYE][platform-scheduler] ${message}`); }

async function post(endpoint) {
  const response = await fetch(endpoint, { method: "POST", headers: { authorization: `Bearer ${token}`, "x-platform-scheduler-token": token, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${endpoint} returned HTTP ${response.status}`);
  return response.json().catch(() => null);
}

async function runOnce() {
  if (running) return;
  if (token.length < 24) {
    if (!warnedDisabled) { warnedDisabled = true; log("disabled: PLATFORM_SCHEDULER_TOKEN is not configured with at least 24 characters"); }
    return;
  }
  running = true;
  try {
    const [soc, integrations, telemetry] = await Promise.all([
      post(huntEndpoint),
      post(integrationEndpoint),
      post(telemetryRecoveryEndpoint),
    ]);
    const executed = soc?.data?.executed ?? soc?.executed ?? 0;
    const synced = integrations?.data?.integrations?.claimed ?? integrations?.integrations?.claimed ?? 0;
    const recovered = telemetry?.data?.recovery?.claimed ?? telemetry?.recovery?.claimed ?? 0;
    if (executed > 0 || synced > 0 || recovered > 0) {
      log(`completed due hunts/rules: ${executed}; connectors: ${synced}; telemetry recovery: ${recovered}`);
    }
  } catch (error) { log(`run deferred: ${error instanceof Error ? error.message : "unknown scheduler error"}`); }
  finally { running = false; }
}

log(`runner active; poll interval ${intervalMs / 1000}s`);
void runOnce();
setInterval(() => void runOnce(), intervalMs);
