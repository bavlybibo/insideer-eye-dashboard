import "server-only";

export function getOpenTelemetryPosture() {
  const disabled = /^(1|true|yes)$/i.test(process.env.OTEL_SDK_DISABLED ?? "");
  const serviceName = process.env.OTEL_SERVICE_NAME?.trim();
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  const tracesExporter = process.env.OTEL_TRACES_EXPORTER?.trim();
  const metricsExporter = process.env.OTEL_METRICS_EXPORTER?.trim();
  const logsExporter = process.env.OTEL_LOGS_EXPORTER?.trim();
  const externalConfigured = !disabled && Boolean(serviceName && endpoint);
  return {
    securityDataModel: "OCSF" as const,
    platformTelemetry: "OpenTelemetry" as const,
    otelConfigured: externalConfigured,
    otlpEndpointConfigured: Boolean(endpoint),
    traces: externalConfigured && tracesExporter !== "none" ? "external-sdk" as const : "not_configured" as const,
    metrics: externalConfigured && metricsExporter !== "none" ? "external-sdk" as const : "not_configured" as const,
    logs: externalConfigured && logsExporter && logsExporter !== "none" ? "external-sdk" as const : "structured-json" as const,
  };
}
