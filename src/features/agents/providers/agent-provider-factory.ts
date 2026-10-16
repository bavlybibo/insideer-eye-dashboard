import "server-only";

import { ApiAgentDataProvider } from "@/features/agents/providers/api-agent-data-provider";
import type { AgentDataProvider } from "@/features/agents/providers/agent-data-provider";
import { CoreAgentDataProvider } from "@/features/agents/providers/core-agent-data-provider";
import type { EntityScope } from "@/types/tenancy";

export function createAgentDataProvider(scope?: EntityScope): AgentDataProvider {
  const requested = (process.env.INSIDEER_AGENT_PROVIDER ?? "postgres").trim().toLowerCase();
  if (requested === "postgres") return new CoreAgentDataProvider(scope);
  if (requested === "api") return new ApiAgentDataProvider();
  throw new Error(`Unsupported live Agent provider mode: ${requested}. Use postgres or api.`);
}
