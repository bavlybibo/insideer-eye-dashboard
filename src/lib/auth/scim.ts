import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import type { EntityScope } from "@/types/tenancy";

const tokenSchema = z.object({
  id: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/iu),
  tenantId: z.string().min(1),
  organizationId: z.string().min(1),
  environmentId: z.string().min(1),
  enabled: z.boolean().default(true),
});

type TokenConfig = z.infer<typeof tokenSchema>;

function configs(): TokenConfig[] {
  const raw = process.env.SCIM_TOKENS_JSON?.trim();
  if (!raw) return [];
  const parsed = z.array(tokenSchema).safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error("SCIM_TOKENS_JSON failed validation.");
  return parsed.data;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function authenticateScim(
  request: Request,
):
  | { ok: true; scope: EntityScope; tokenId: string }
  | { ok: false; status: number; message: string } {
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/iu.exec(authorization);
  if (!match) return { ok: false, status: 401, message: "Bearer authentication is required." };

  const actual = digest(match[1]);
  for (const item of configs().filter((config) => config.enabled)) {
    const expected = Buffer.from(item.sha256, "hex");
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
      return {
        ok: true,
        scope: {
          tenantId: item.tenantId,
          organizationId: item.organizationId,
          environmentId: item.environmentId,
        },
        tokenId: item.id,
      };
    }
  }
  return { ok: false, status: 401, message: "The SCIM bearer token is invalid." };
}

export function parseIfMatch(request: Request) {
  const raw = request.headers.get("if-match")?.trim();
  if (!raw || raw === "*") return undefined;
  const match = /^(?:W\/)?"(\d+)"$/u.exec(raw);
  if (!match) throw new Error("Malformed SCIM If-Match ETag.");
  return Number(match[1]);
}

export function scimJson(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/scim+json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

export function scimError(status: number, detail: string, scimType?: string) {
  const response = scimJson(
    {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"],
      status: String(status),
      detail,
      ...(scimType ? { scimType } : {}),
    },
    status,
  );
  if (status === 401) response.headers.set("www-authenticate", 'Bearer realm="INSIDEER EYE SCIM"');
  return response;
}
