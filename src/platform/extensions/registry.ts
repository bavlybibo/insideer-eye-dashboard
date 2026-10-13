import type { Permission } from "@/types/auth";
import type { InsideerModuleManifest, EntityWorkspaceExtension } from "@/platform/modules/types";

export function collectEntityWorkspaceExtensions(
  manifests: readonly InsideerModuleManifest[],
  entityType: EntityWorkspaceExtension["entityType"],
  capabilities: ReadonlySet<string>,
  hasPermission: (permission: Permission) => boolean,
) {
  return manifests
    .filter((manifest) => manifest.state !== "disabled")
    .flatMap((manifest) => manifest.entityExtensions)
    .filter((extension) => extension.entityType === entityType)
    .filter(
      (extension) =>
        !extension.requiredCapability || capabilities.has(extension.requiredCapability),
    )
    .filter((extension) => (extension.permissions ?? []).every(hasPermission))
    .sort((left, right) => (left.priority ?? 100) - (right.priority ?? 100));
}
