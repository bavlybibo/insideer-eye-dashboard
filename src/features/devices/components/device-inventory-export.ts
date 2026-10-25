import type { DeviceInventoryData } from "@/types/device";

type DeviceRow = DeviceInventoryData["devices"][number];

function escapeCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export function createDeviceInventoryCsv(devices: DeviceRow[]) {
  const rows = [
    [
      "Hostname",
      "User",
      "Platform",
      "State",
      "Risk",
      "Agent",
      "Last observed",
      "Policy",
      "Patch",
    ],
    ...devices.map((device) => [
      device.hostname,
      device.user,
      `${device.os} ${device.osVersion}`,
      device.status,
      String(device.riskScore),
      device.agentStatus,
      device.lastSeen,
      device.policy,
      device.patchStatus,
    ]),
  ];

  return rows.map((row) => row.map(escapeCsv).join(",")).join("\n");
}

export function downloadDeviceInventoryCsv(devices: DeviceRow[]) {
  const url = URL.createObjectURL(
    new Blob([createDeviceInventoryCsv(devices)], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `insideer-eye-devices-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
