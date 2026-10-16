import "server-only";

import { DevelopmentInsiderRiskRepository } from "@/repositories/development-insider-risk.repository";
import type { InsiderRiskRepository } from "@/repositories/insider-risk.repository";
import { getPostgresClient, PostgresInsiderRiskRepository } from "@/repositories/postgres-insider-risk.repository";

let singleton: InsiderRiskRepository | null = null;

export function getInsiderRiskRepository(): InsiderRiskRepository {
  if (singleton) return singleton;

  const mode =
    process.env.PERSISTENCE_MODE ??
    (process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL ? "postgres" : "development");
  if (mode === "postgres") {
    const repository = new PostgresInsiderRiskRepository(getPostgresClient());
    singleton = repository;
    return repository;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Production requires PERSISTENCE_MODE=postgres and DATABASE_RUNTIME_URL. " +
        "Development JSON persistence is intentionally blocked in production.",
    );
  }

  const repository = new DevelopmentInsiderRiskRepository();
  singleton = repository;
  return repository;
}

export function resetInsiderRiskRepositoryForTests() {
  singleton = null;
}
