import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { DEFAULT_ENTITY_SCOPE } from "@/config/tenant-defaults";
import type { EntityScope } from "@/types/tenancy";

export type CollectorIdentity = {
  collectorId: string;
  scope: EntityScope;
};

type CollectorRegistration = CollectorIdentity & {
  tokenHash: string;
};

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function getRegistrations(): CollectorRegistration[] {
  const configured = process.env.COLLECTOR_REGISTRATIONS_JSON;
  if (configured) {
    const parsed = JSON.parse(configured) as unknown;
    if (!Array.isArray(parsed)) throw new Error("COLLECTOR_REGISTRATIONS_JSON must be an array.");
    return parsed.map((value) => {
      if (!value || typeof value !== "object") {
        throw new Error("Invalid collector registration.");
      }
      const registration = value as Partial<CollectorRegistration>;
      if (
        !registration.collectorId ||
        !registration.tokenHash ||
        !registration.scope?.tenantId ||
        !registration.scope.organizationId ||
        !registration.scope.environmentId
      ) {
        throw new Error("Collector registrations require collectorId, tokenHash, and scope.");
      }
      return registration as CollectorRegistration;
    });
  }

  if (
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_DEVELOPMENT_COLLECTOR !== "false"
  ) {
    return [
      {
        collectorId: "collector_development",
        tokenHash: sha256(process.env.DEVELOPMENT_COLLECTOR_TOKEN ?? "insideer-eye-dev-collector"),
        scope: DEFAULT_ENTITY_SCOPE,
      },
    ];
  }

  return [];
}

export function authenticateCollector(request: Request):
  | { ok: true; identity: CollectorIdentity }
  | { ok: false; status: number; message: string } {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  if (!token) {
    return { ok: false, status: 401, message: "Collector authentication required." };
  }

  const tokenHash = sha256(token);
  const registration = getRegistrations().find((item) =>
    safeEqual(item.tokenHash, tokenHash),
  );
  if (!registration) {
    return { ok: false, status: 401, message: "Collector authentication failed." };
  }

  return {
    ok: true,
    identity: {
      collectorId: registration.collectorId,
      scope: registration.scope,
    },
  };
}

export function ensureCollectorScope(identity: CollectorIdentity, payloadScope: EntityScope) {
  return (
    identity.scope.tenantId === payloadScope.tenantId &&
    identity.scope.organizationId === payloadScope.organizationId &&
    identity.scope.environmentId === payloadScope.environmentId
  );
}

export function hashCollectorToken(token: string) {
  return sha256(token);
}
