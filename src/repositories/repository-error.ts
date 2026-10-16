import type { DomainErrorCode } from "@/types/decision-control-plane";

export class RepositoryError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "RepositoryError";
  }
}
