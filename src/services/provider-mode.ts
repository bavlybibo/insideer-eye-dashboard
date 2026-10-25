export type ExternalProviderMode = "disabled" | "api";
export type CoreProviderMode = "development-memory" | "postgres";
export type ShellProviderMode = ExternalProviderMode | CoreProviderMode;

function normalizeProviderMode(value: string | undefined, fallback: string): string {
  return (value ?? fallback).trim().toLowerCase();
}

/**
 * External providers are disabled by default. Legacy `mock` is accepted only as
 * a compatibility alias for disabled so upgraded environment files cannot
 * create synthetic provider truth.
 */
export function resolveExternalProviderMode(
  value: string | undefined,
  label: string,
): ExternalProviderMode {
  const providerMode = normalizeProviderMode(value, "disabled");
  if (providerMode === "mock") return "disabled";
  if (providerMode === "disabled" || providerMode === "api") return providerMode;
  throw new Error(`Unsupported ${label} provider mode: ${providerMode}`);
}

export function resolveShellProviderMode(
  value: string | undefined,
  label: string,
): ShellProviderMode {
  const providerMode = normalizeProviderMode(value, "disabled");
  if (providerMode === "mock") return "disabled";
  if (
    providerMode === "disabled" ||
    providerMode === "api" ||
    providerMode === "development-memory" ||
    providerMode === "postgres"
  ) return providerMode;
  throw new Error(`Unsupported ${label} provider mode: ${providerMode}`);
}
