import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const agentRoot =
  process.env.A2D3_AGENT_ROOT || "C:/Users/PC/Downloads/insideer-eye-agent-a2d3-endpoint-operations-dev/IE-A2D3-DEV";
const failures = [];
const checks = [];
const read = (base, file) => readFileSync(path.join(base, file), "utf8").replace(/\r\n/g, "\n");
const check = (condition, label) => {
  checks.push({ label, ok: Boolean(condition) });
  if (!condition) failures.push(label);
};

const dashboardHeartbeat = read(root, "src/types/agent-control-plane/heartbeat.ts");
const dashboardSchema = read(root, "src/schemas/agent-control-plane.schema.ts");
const route = read(root, "src/app/api/agents/[agentId]/usb-inventory/route.ts");
const endpoint = read(root, "src/components/operational/endpoint-control-usb-files-panel.tsx");
const inventorySection = read(root, "src/components/operational/endpoint-control-usb-inventory-section.tsx");
const agentHeartbeatPath = path.join(agentRoot, "src/models/identity_heartbeat.rs");
const agentBuilderPath = path.join(agentRoot, "src/runtime/enterprise_health.rs");

check(existsSync(agentHeartbeatPath) && existsSync(agentBuilderPath), "A2D3 Agent development sources are available");
if (existsSync(agentHeartbeatPath) && existsSync(agentBuilderPath)) {
  const agentHeartbeat = read(agentRoot, "src/models/identity_heartbeat.rs");
  const agentBuilder = read(agentRoot, "src/runtime/enterprise_health.rs");
  for (const field of [
    "device_hash",
    "vendor_id",
    "product_id",
    "label",
    "device_class",
    "is_storage",
    "approved",
    "connected",
    "effective_access",
    "last_seen_at",
  ])
    check(agentHeartbeat.includes(`pub ${field}`), `Agent current USB contract includes ${field}`);
  check(agentBuilder.includes('schema_version: "1.3"'), "Agent emits heartbeat 1.3");
  check(agentBuilder.includes("removable_devices"), "Agent snapshot is sourced from existing bounded inventory");
}
check(dashboardHeartbeat.includes("UsbDeviceInventoryV1"), "Dashboard types the USB inventory v1 contract");
check(
  dashboardSchema.includes("usbInventory: usbDeviceInventoryV1Schema.optional()"),
  "Dashboard validates the USB inventory contract",
);
check(route.includes("AUTHORITATIVE_CURRENT_STATE"), "USB API classifies current-state truth explicitly");
check(
  inventorySection.includes("Connected now") && endpoint.includes("Recent device history"),
  "Endpoint Control separates current state from history",
);
check(endpoint.includes("EndpointCommandFeedback"), "USB response exposes terminal receipts and verification");
check(endpoint.includes("physical ports are unaffected"), "USB device response does not claim physical-port control");

console.log(
  JSON.stringify(
    { audit: "A2D3.2 operator USB", checks, failures, result: failures.length ? "FAIL" : "PASS" },
    null,
    2,
  ),
);
if (failures.length) process.exit(1);
