import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { hasPermission } from "@/config/rbac";
import { DeviceInventoryWorkspace } from "@/features/devices/components/device-inventory-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getDeviceInventory } from "@/services/device.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Devices" };

export default async function DevicesPage() {
  const user = await requirePagePermission("devices.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "devices.view")) redirect("/unauthorized");

  const data = await getDeviceInventory(user);
  return (
    <DeviceInventoryWorkspace
      data={data}
      canManage={process.env.AGENT_PILOT_ROSTER === undefined && hasPermission(user.role, "devices.manage")}
      canIsolate={process.env.AGENT_PILOT_ROSTER === undefined && hasPermission(user.role, "devices.isolate")}
    />
  );
}
