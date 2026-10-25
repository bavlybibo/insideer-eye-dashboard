import "server-only";

import { deviceDetailSchema, deviceInventoryDataSchema } from "@/schemas/device.schema";
import { ProviderHttpError, providerRequest } from "@/services/provider-http";
import { resolveExternalProviderMode } from "@/services/provider-mode";
import { buildDeviceDetail, buildDeviceInventory, getEndpointSnapshot } from "@/services/endpoint-intelligence.service";
import type { DeviceDetail, DeviceInventoryData } from "@/types/device";
import type { EntityScope } from "@/types/tenancy";

function deviceMode() {
  return resolveExternalProviderMode(process.env.INSIDEER_DEVICE_PROVIDER, "Device");
}

function deviceEndpoint(path = "") {
  const base = process.env.INSIDEER_DEVICE_API_URL?.trim().replace(/\/$/, "");
  return base ? `${base}${path}` : undefined;
}

export async function getDeviceInventory(scope?: EntityScope): Promise<DeviceInventoryData> {
  if (scope) {
    const snapshot = await getEndpointSnapshot(scope);
    if (snapshot.agents.length) return buildDeviceInventory(snapshot);
  }

  const endpoint = deviceEndpoint();
  if (deviceMode() === "api" && endpoint) {
    const data = await providerRequest<DeviceInventoryData>({
      provider: "Device Inventory",
      url: endpoint,
      token: process.env.INSIDEER_DEVICE_API_TOKEN?.trim() || undefined,
      timeoutMs: 10_000,
      retries: 2,
      maximumResponseBytes: 12 * 1024 * 1024,
      schema: deviceInventoryDataSchema,
    });
    return {
      ...data,
      availability: data.availability ?? (data.devices.length ? undefined : {
        state: "observed-zero",
        detail: "The configured Device Inventory provider returned zero managed endpoints in this scope.",
        source: "external-provider",
      }),
    };
  }

  return {
    summary: { total: 0, online: 0, attention: 0, isolated: 0, offline: 0, highRisk: 0, highRiskThreshold: 50, patchCompliance: 0, agentCoverage: 0, encryptionCoverage: 0, staleAgents: 0, policyConflicts: 0 },
    devices: [],
    filterOptions: { departments: [], policies: [] },
    availability: {
      state: "not-collected",
      detail: "No managed Native Agent is enrolled and no external Device Inventory API is configured for this scope.",
      source: "none",
    },
  };
}

export async function getDeviceById(deviceId: string, scope?: EntityScope): Promise<DeviceDetail | null> {
  if (scope) {
    const snapshot = await getEndpointSnapshot(scope);
    const live = buildDeviceDetail(snapshot, deviceId);
    if (live) return live;
  }

  const endpoint = deviceEndpoint(`/${encodeURIComponent(deviceId)}`);
  if (deviceMode() !== "api" || !endpoint) return null;
  try {
    return await providerRequest<DeviceDetail>({
      provider: "Device Inventory",
      url: endpoint,
      token: process.env.INSIDEER_DEVICE_API_TOKEN?.trim() || undefined,
      timeoutMs: 10_000,
      retries: 2,
      maximumResponseBytes: 4 * 1024 * 1024,
      schema: deviceDetailSchema,
    });
  } catch (error) {
    if (error instanceof ProviderHttpError && error.status === 404) return null;
    throw error;
  }
}
