import { authorizeApi } from "@/lib/api/auth";
import { getCorrelationId } from "@/lib/api/request";
import { apiError, apiOk } from "@/lib/api/response";

function provider(name: string, urlName: string) {
  const mode = process.env[name]?.trim() || "disabled";
  const endpoint = process.env[urlName]?.trim();
  return { mode, configured: mode === "postgres" || Boolean(endpoint), endpointConfigured: Boolean(endpoint) };
}

export async function GET(request: Request) {
  const auth = await authorizeApi("settings.view", request);
  if (!auth.ok) return apiError(auth.message, auth.status);
  return apiOk({
    version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.63.3-r13.5-product-language-states",
    environment: process.env.NODE_ENV ?? "production",
    providers: {
      agent: provider("INSIDEER_AGENT_PROVIDER", "INSIDEER_AGENT_API_URL"),
      identity: provider("INSIDEER_IDENTITY_PROVIDER", "INSIDEER_IDENTITY_API_URL"),
      device: provider("INSIDEER_DEVICE_PROVIDER", "INSIDEER_DEVICE_API_URL"),
    },
    dataFabric: { workspace: "/integrations", detail: "Third-party security data connectors are governed in Data Fabric, not shell provider flags." },
    runtimeMutationsSupported: false,
    detail: "Runtime settings are managed through deployment environment files. No synthetic settings are returned.",
  }, { source: "backend-core", scope: auth.scope, correlationId: getCorrelationId(request) });
}
