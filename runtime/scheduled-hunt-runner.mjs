import process from "node:process";

// Compatibility only: HUNT_SCHEDULER_TOKEN is accepted for upgraded deployments; PLATFORM_SCHEDULER_TOKEN is canonical.
const token = process.env.PLATFORM_SCHEDULER_TOKEN?.trim() || process.env.HUNT_SCHEDULER_TOKEN?.trim() || "";
const huntEndpoint = process.env.HUNT_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/hunts/scheduled/run";
const integrationEndpoint = process.env.INTEGRATION_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/integrations/scheduled/run";
const telemetryRecoveryEndpoint = process.env.TELEMETRY_RECOVERY_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/telemetry/recovery/run";
const behaviorEndpoint = process.env.BEHAVIOR_SCHEDULER_URL?.trim() || "http://console:3000/api/internal/behavior-intelligence/run";
const heartbeatEndpoint = process.env.PLATFORM_SCHEDULER_HEARTBEAT_URL?.trim() || "http://console:3000/api/internal/platform/runtime-heartbeat";
const instanceId = process.env.PLATFORM_INSTANCE_ID?.trim() || "scheduler-unidentified";
const releaseVersion = process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "unknown";
const intervalMs = 60_000;
let running = false;
let warnedDisabled = false;

function log(level, event, detail = {}) {
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), level, component: "platform-scheduler", event, ...detail }));
}

async function post(endpoint, label) {
  const response = await fetch(endpoint, { method: "POST", headers: { authorization: `Bearer ${token}`, "x-platform-scheduler-token": token, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${label} returned HTTP ${response.status}`);
  return response.json().catch(() => null);
}

async function heartbeat(state, completed, error) {
  const response = await fetch(heartbeatEndpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "x-platform-scheduler-token": token, "content-type": "application/json" },
    body: JSON.stringify({ instanceId, releaseVersion, state, completed, ...(error ? { error } : {}) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`scheduler heartbeat returned HTTP ${response.status}`);
}

async function runOnce() {
  if (running) return;
  if (token.length < 24) {
    if (!warnedDisabled) { warnedDisabled = true; log("warn", "scheduler.disabled", { reason: "PLATFORM_SCHEDULER_TOKEN is not configured with at least 24 characters" }); }
    return;
  }
  running = true;
  try {
    const [soc, integrations, telemetry] = await Promise.all([
      post(huntEndpoint, "scheduled hunts"),
      post(integrationEndpoint, "scheduled integrations"),
      post(telemetryRecoveryEndpoint, "telemetry recovery"),
    ]);
    if (process.env.BEHAVIOR_INFERENCE_ENABLED === "1" || process.env.BEHAVIOR_AUTO_PREPARE_ENABLED === "1") await post(behaviorEndpoint, "behavior inference queue");
    const executed = soc?.data?.executed ?? soc?.executed ?? 0;
    const synced = integrations?.data?.integrations?.claimed ?? integrations?.integrations?.claimed ?? 0;
    const recovered = telemetry?.data?.recovery?.claimed ?? telemetry?.recovery?.claimed ?? 0;
    const completed = { huntsAndRules: executed, integrations: synced, telemetryRecovery: recovered };
    await heartbeat("ready", completed);
    log("info", "scheduler.cycle_completed", completed);
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "unknown scheduler error";
    try { await heartbeat("degraded", { huntsAndRules: 0, integrations: 0, telemetryRecovery: 0 }, message); }
    catch (heartbeatError) { log("error", "scheduler.heartbeat_failed", { reason: heartbeatError instanceof Error ? heartbeatError.message.slice(0, 500) : "unknown heartbeat error" }); }
    log("warn", "scheduler.cycle_deferred", { reason: message });
  }
  finally { running = false; }
}

log("info", "scheduler.started", { pollIntervalSeconds: intervalMs / 1000, instanceId });
void runOnce();
setInterval(() => void runOnce(), intervalMs);
