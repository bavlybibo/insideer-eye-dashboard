import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { API_CONTRACTS } from "@/config/api-contracts";
import { hasPermission } from "@/config/rbac";
import { collectEntityWorkspaceExtensions } from "@/platform/extensions/registry";
import { moduleCapabilityResolution, registeredModules } from "@/platform/modules/catalog";
import { DeviceDetailWorkspace } from "@/features/devices/components/device-detail-workspace";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { ApiError } from "@/services/http-client";
import { serverApiRequest } from "@/services/server-api";
import { getShellData } from "@/services/shell.service";
import { getUserManagementData } from "@/services/user.service";
import type { ApiEnvelope } from "@/types/control-plane";
import type { DeviceDetail } from "@/types/device";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ deviceId: string }>;
}): Promise<Metadata> {
  const { deviceId } = await params;
  return { title: `Device ${deviceId}` };
}

export default async function DeviceDetailPage({
  params,
}: {
  params: Promise<{ deviceId: string }>;
}) {
  const user = await requirePagePermission("devices.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "devices.view")) redirect("/unauthorized");

  const { deviceId } = await params;
  let response: ApiEnvelope<DeviceDetail>;
  try {
    response = await serverApiRequest<ApiEnvelope<DeviceDetail>>(
      API_CONTRACTS.devices.detail(deviceId),
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  const [shell, directory] = await Promise.all([getShellData(user), getUserManagementData(user)]);
  const linkedPerson = directory.users.find((person) => person.devices.some((device) => device.id === deviceId));
  const canManageIdentity = hasPermission(user.role, "users.manage");
  const identityCandidates = canManageIdentity ? directory.users
    .filter((person) => person.identityContext?.authority === "iam")
    .map((person) => ({ id: person.id, name: person.name, email: person.email })) : [];
  const identitySupportContext = linkedPerson ? {
    userId: linkedPerson.id,
    name: linkedPerson.name,
    email: linkedPerson.email,
    authority: linkedPerson.identityContext?.authority ?? "endpoint_only",
    linkState: linkedPerson.identityContext?.linkState ?? "unlinked",
    endpointUserKeys: linkedPerson.identityContext?.endpointUserKeys ?? [],
    supportSummary: hasPermission(user.role, "support.view") ? linkedPerson.supportSummary : undefined,
  } as const : undefined;
  const healthByModule = new Map(shell.moduleHealth.map((item) => [item.moduleId, item]));
  const extensions = collectEntityWorkspaceExtensions(
    registeredModules,
    "device",
    moduleCapabilityResolution.available,
    (permission) => hasPermission(user.role, permission),
  ).map((extension) => {
    const moduleId = registeredModules.find((manifest) => manifest.entityExtensions.some((item) => item.id === extension.id))?.id ?? "unknown-module";
    const health = healthByModule.get(moduleId);
    return {
      id: extension.id,
      label: extension.label,
      route: extension.route,
      moduleId,
      state: health?.state === "disabled" ? "unconfigured" as const : health?.state ?? "unconfigured" as const,
      detail: health?.detail ?? "Module health has not been confirmed by Backend Core.",
    };
  });

  return (
    <DeviceDetailWorkspace
      device={response.data}
      canManage={hasPermission(user.role, "devices.manage")}
      canIsolate={hasPermission(user.role, "devices.isolate")}
      moduleTabs={extensions}
      identitySupportContext={identitySupportContext}
      canManageIdentity={canManageIdentity}
      canViewBehavior={hasPermission(user.role, "risk.view")}
      identityCandidates={identityCandidates}
    />
  );
}
