import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(file, "utf8");

test("A2D3.2 carries a versioned authoritative USB snapshot instead of reconstructing current state", () => {
  const heartbeat = read("src/types/agent-control-plane/heartbeat.ts");
  const schema = read("src/schemas/agent-control-plane.schema.ts");
  const route = read("src/app/api/agents/[agentId]/usb-inventory/route.ts");
  const surface = read("src/components/operational/endpoint-control-usb-files-panel.tsx");
  const inventorySurface = read("src/components/operational/endpoint-control-usb-inventory-section.tsx");
  assert.match(heartbeat, /UsbDeviceInventoryV1/);
  assert.match(heartbeat, /schemaVersion: "1\.0"/);
  assert.match(schema, /schemaVersion: z\.enum\(\["1\.0", "1\.1", "1\.2", "1\.3"\]\)/);
  assert.match(schema, /usbInventory: usbDeviceInventoryV1Schema\.optional\(\)/);
  assert.match(route, /AUTHORITATIVE_CURRENT_STATE/);
  assert.match(route, /Event history is not used as a substitute/);
  assert.match(inventorySurface, /Connected now/);
  assert.match(surface, /Recent device history/);
  assert.match(surface, /inventory\?\.inventory\?\.devices\.filter\(\(device\) => device\.connected\)/);
  assert.match(surface, /const currentDevices = inventory\?\.inventory\?\.devices\.filter/);
  assert.match(surface, /const history =\s+usbObservation\.data\?\.events\.map/);
});

test("A2D3.2 USB response preserves readiness, rollback and terminal verification truth", () => {
  const surface = read("src/components/operational/endpoint-control-usb-files-panel.tsx");
  const inventorySurface = read("src/components/operational/endpoint-control-usb-inventory-section.tsx");
  for (const command of [
    "restrict_usb_storage",
    "restore_usb_storage",
    "set_removable_read_only",
    "restore_removable_write_access",
    "disable_usb_device",
    "enable_usb_device",
  ])
    assert.match(surface, new RegExp(command));
  for (const label of [
    "Target",
    "Current state",
    "Policy",
    "Provider ready",
    "Permission",
    "Expected impact",
    "Rollback",
  ])
    assert.match(inventorySurface, new RegExp(label));
  assert.match(surface, /command\?\.state === "completed" && Boolean\(command\.verificationHash\)/);
  assert.match(surface, /execution is not yet verified/);
  assert.match(surface, /physical ports are unaffected/);
});

test("A2D3.2 Agent Detail uses the same current-state contract", () => {
  const detail = read("src/features/agents/components/agent-detail-overview-sensors.tsx");
  assert.match(detail, /latestHeartbeat\?\.usbInventory/);
  assert.match(detail, /Historical connect\/remove events are not used to reconstruct current state/);
  assert.match(detail, /Authoritative current state/);
});
