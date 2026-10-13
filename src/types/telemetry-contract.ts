export const supportedTelemetryEventSchemaVersions = ["1.0", "1.1", "2.0"] as const;

export type SupportedTelemetryEventSchemaVersion =
  (typeof supportedTelemetryEventSchemaVersions)[number];

export function isSupportedTelemetryEventSchemaVersion(
  value: unknown,
): value is SupportedTelemetryEventSchemaVersion {
  return typeof value === "string"
    && supportedTelemetryEventSchemaVersions.includes(value as SupportedTelemetryEventSchemaVersion);
}

export function isWellFormedUnsupportedTelemetryEventSchemaVersion(
  value: unknown,
): value is string {
  return typeof value === "string"
    && /^\d+\.\d+$/.test(value)
    && !isSupportedTelemetryEventSchemaVersion(value);
}
