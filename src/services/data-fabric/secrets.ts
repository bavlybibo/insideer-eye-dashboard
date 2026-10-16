import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import type { SecretReference } from "@/types/data-fabric";

export function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function compareTokenDigest(token: string, expectedHex?: string) {
  if (!expectedHex || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const actual = Buffer.from(sha256(token), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function resolveSecretReference(reference?: SecretReference) {
  if (!reference) return undefined;
  if (reference.startsWith("external:")) {
    throw new Error("External secret references require a deployment secret resolver; the secret is never stored in INSIDEER EYE.");
  }
  const variable = reference.slice("env:".length);
  if (!/^[A-Z][A-Z0-9_]{2,127}$/.test(variable)) throw new Error("Environment secret reference is invalid.");
  const value = process.env[variable]?.trim();
  if (!value) throw new Error(`Secret environment variable ${variable} is not configured.`);
  return value;
}

export function secretReferencePosture(reference?: SecretReference) {
  if (!reference) return { configured: false, resolvable: false, mode: "none" as const };
  if (reference.startsWith("external:")) return { configured: true, resolvable: false, mode: "external" as const };
  const variable = reference.slice(4);
  return { configured: true, resolvable: Boolean(process.env[variable]?.trim()), mode: "environment" as const };
}
