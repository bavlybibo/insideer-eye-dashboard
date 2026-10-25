export type NetworkErrorCode = "MALFORMED" | "UNSUPPORTED_SCHEMA" | "AUTHENTICATION_FAILED" | "SCOPE_MISMATCH" | "PERMISSION_DENIED" | "DUPLICATE" | "RATE_LIMITED" | "PROVIDER_UNAVAILABLE" | "RETRYABLE_STORAGE_FAILURE" | "PERMANENT_REJECTION";

export class NetworkSensorError extends Error {
  constructor(readonly code: NetworkErrorCode, readonly status: number, message: string) { super(message); }
}

export function networkFailure(code: NetworkErrorCode, status: number, message: string): never {
  throw new NetworkSensorError(code, status, message);
}
