import "server-only";

import type { AgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository";
import { PostgresAgentControlPlaneRepository } from "@/repositories/postgres-agent-control-plane.repository";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";

let singleton: AgentControlPlaneRepository | null = null;

export function getAgentControlPlaneRepository(): AgentControlPlaneRepository {
  if (singleton) return singleton;
  const mode = (process.env.AGENT_CONTROL_PLANE_MODE ?? "postgres").trim().toLowerCase();
  if (mode !== "postgres") {
    throw new Error(`Live Agent Control Plane requires AGENT_CONTROL_PLANE_MODE=postgres; received ${mode}.`);
  }
  if (!(process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL)) {
    throw new Error("Live Agent Control Plane requires DATABASE_RUNTIME_URL or DATABASE_URL.");
  }
  singleton = new PostgresAgentControlPlaneRepository(getPostgresClient());
  return singleton;
}

export function resetAgentControlPlaneRepositoryForTests() {
  singleton = null;
}
