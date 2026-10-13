import type { InsideerModuleManifest } from "@/platform/modules/types";

export type CapabilityResolution = {
  available: ReadonlySet<string>;
  unavailable: ReadonlyMap<string, readonly string[]>;
};

export function resolveModuleCapabilities(
  manifests: readonly InsideerModuleManifest[],
): CapabilityResolution {
  const declared = new Set(
    manifests
      .filter((manifest) => manifest.state !== "disabled")
      .flatMap((manifest) => manifest.capabilities.map((capability) => capability.id)),
  );
  const available = new Set<string>();
  const unavailable = new Map<string, readonly string[]>();

  let changed = true;
  while (changed) {
    changed = false;
    for (const manifest of manifests) {
      if (manifest.state === "disabled") continue;
      for (const capability of manifest.capabilities) {
        if (available.has(capability.id)) continue;
        const missing = (capability.dependsOn ?? []).filter(
          (dependency) => !declared.has(dependency) || !available.has(dependency),
        );
        if (!missing.length) {
          available.add(capability.id);
          unavailable.delete(capability.id);
          changed = true;
        } else {
          unavailable.set(capability.id, missing);
        }
      }
    }
  }

  return { available, unavailable };
}
