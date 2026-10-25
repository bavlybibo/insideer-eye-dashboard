import type { Permission } from "@/types/auth";
import type {
  InsideerModuleManifest,
  ModuleRegistrationIssue,
  ModuleRegistrationResult,
} from "@/platform/modules/types";

const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

export class InsideerModuleRegistry {
  private readonly manifests = new Map<string, InsideerModuleManifest>();
  private readonly routeOwners = new Map<string, string>();
  private readonly extensionOwners = new Map<string, string>();

  constructor(private readonly knownPermissions: ReadonlySet<Permission>) {}

  register(manifest: InsideerModuleManifest): ModuleRegistrationResult {
    const issues = this.validate(manifest);
    if (issues.length) return { ok: false, issues };

    this.manifests.set(manifest.id, manifest);
    for (const route of manifest.routes) this.routeOwners.set(route.path, manifest.id);
    for (const extension of manifest.entityExtensions) {
      this.extensionOwners.set(`${extension.entityType}:${extension.id}`, manifest.id);
    }
    return { ok: true, manifest };
  }

  registerOrThrow(manifest: InsideerModuleManifest) {
    const result = this.register(manifest);
    if (!result.ok) {
      const detail = result.issues.map((issue) => `${issue.code}: ${issue.detail}`).join("; ");
      throw new Error(`Module ${manifest.id} rejected: ${detail}`);
    }
    return result.manifest;
  }

  get(moduleId: string) {
    return this.manifests.get(moduleId);
  }

  list() {
    return [...this.manifests.values()];
  }

  listEnabled() {
    return this.list().filter((manifest) => manifest.state !== "disabled");
  }

  collectCapabilities() {
    return new Set(this.listEnabled().flatMap((manifest) => manifest.capabilities.map((item) => item.id)));
  }

  resolveCapabilityIssues() {
    const available = this.collectCapabilities();
    const issues: ModuleRegistrationIssue[] = [];
    for (const manifest of this.listEnabled()) {
      for (const capability of manifest.capabilities) {
        for (const dependency of capability.dependsOn ?? []) {
          if (!available.has(dependency)) {
            issues.push({
              code: "CAPABILITY_DEPENDENCY_MISSING",
              moduleId: manifest.id,
              detail: `${capability.id} requires ${dependency}`,
            });
          }
        }
      }
    }
    return issues;
  }

  private validate(manifest: InsideerModuleManifest) {
    const issues: ModuleRegistrationIssue[] = [];
    if (!manifest.id.trim() || !manifest.name.trim() || !VERSION_PATTERN.test(manifest.version)) {
      issues.push({
        code: "INVALID_MANIFEST",
        moduleId: manifest.id || "unknown",
        detail: "A stable ID, name, and semantic version are required.",
      });
    }
    if (manifest.trustedSource !== "local-package" && manifest.trustedSource !== "server-signed-manifest") {
      issues.push({
        code: "INVALID_MANIFEST",
        moduleId: manifest.id,
        detail: "Untrusted remote JavaScript modules are not supported.",
      });
    }
    if (this.manifests.has(manifest.id)) {
      issues.push({
        code: "DUPLICATE_MODULE_ID",
        moduleId: manifest.id,
        detail: `Module ID ${manifest.id} is already registered.`,
      });
    }

    const routeIds = new Set(manifest.routes.map((route) => route.id));
    const localPaths = new Set<string>();
    for (const route of manifest.routes) {
      if (!route.path.startsWith("/") || localPaths.has(route.path) || this.routeOwners.has(route.path)) {
        issues.push({
          code: "DUPLICATE_ROUTE",
          moduleId: manifest.id,
          detail: `Route ${route.path} is invalid or already owned by ${this.routeOwners.get(route.path) ?? manifest.id}.`,
        });
      }
      localPaths.add(route.path);
      for (const permission of route.permissions ?? []) this.validatePermission(manifest.id, permission, issues);
    }

    for (const item of manifest.permissions) this.validatePermission(manifest.id, item.permission, issues);
    for (const item of manifest.entityExtensions) {
      const key = `${item.entityType}:${item.id}`;
      if (this.extensionOwners.has(key)) {
        issues.push({
          code: "DUPLICATE_EXTENSION",
          moduleId: manifest.id,
          detail: `Extension ${key} is already registered.`,
        });
      }
      for (const permission of item.permissions ?? []) this.validatePermission(manifest.id, permission, issues);
    }
    for (const item of manifest.commands) {
      for (const permission of item.permissions ?? []) this.validatePermission(manifest.id, permission, issues);
    }
    for (const item of manifest.settingsPages) {
      for (const permission of item.permissions ?? []) this.validatePermission(manifest.id, permission, issues);
    }
    for (const item of manifest.navigation) {
      if (!routeIds.has(item.routeId)) {
        issues.push({
          code: "UNKNOWN_ROUTE_REFERENCE",
          moduleId: manifest.id,
          detail: `Navigation item ${item.id} references unknown route ${item.routeId}.`,
        });
      }
    }
    return issues;
  }

  private validatePermission(
    moduleId: string,
    permission: Permission,
    issues: ModuleRegistrationIssue[],
  ) {
    if (!this.knownPermissions.has(permission)) {
      issues.push({
        code: "UNKNOWN_PERMISSION",
        moduleId,
        detail: `Permission ${permission} is not declared by the platform.`,
      });
    }
  }
}
