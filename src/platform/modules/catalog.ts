import { ROLE_PERMISSIONS } from "@/config/rbac";
import { resolveModuleCapabilities } from "@/platform/capabilities/registry";
import { networkCenterManifest } from "@/platform/modules/manifests/network-center";
import { rulesPolicyCenterManifest } from "@/platform/modules/manifests/rules-policy-center";
import { InsideerModuleRegistry } from "@/platform/modules/registry";
import type { InsideerModuleManifest } from "@/platform/modules/types";
import type { Permission } from "@/types/auth";

const knownPermissions = new Set<Permission>(
  Object.values(ROLE_PERMISSIONS).flatMap((permissions) => [...permissions]),
);

export const moduleRegistry = new InsideerModuleRegistry(knownPermissions);

const trustedManifests: readonly InsideerModuleManifest[] = [
  networkCenterManifest,
  rulesPolicyCenterManifest,
];

for (const manifest of trustedManifests) moduleRegistry.registerOrThrow(manifest);

export const registeredModules = moduleRegistry.list();
export const moduleCapabilityResolution = resolveModuleCapabilities(registeredModules);
