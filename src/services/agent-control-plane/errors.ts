import "server-only";

import { RepositoryError } from "@/repositories/repository-error";

export class AgentControlPlaneError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function normalizeRepositoryError(cause: unknown): never {
  if (cause instanceof AgentControlPlaneError) throw cause;
  if (cause instanceof RepositoryError) {
    throw new AgentControlPlaneError(
      cause.code,
      cause.message,
      cause.code === "VERSION_CONFLICT" ? 409 : 400,
      cause.details,
    );
  }
  throw cause;
}
