import { z } from "zod";

export const endpointSessionPresenceSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    sessionId: z.number().int().nonnegative().max(1_000_000),
    userSidHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
    resolvedUser: z.string().min(1).max(320).optional(),
    sessionType: z.enum(["console", "rdp", "other"]),
    connectionState: z.enum([
      "active",
      "connected",
      "connect_query",
      "shadow",
      "disconnected",
      "idle",
      "reset",
      "down",
      "init",
      "unknown",
    ]),
    lockState: z.enum(["locked", "unlocked", "unknown"]),
    startedAt: z.string().datetime().optional(),
    lastTransitionAt: z.string().datetime(),
    providerState: z.enum(["native_event_reconciled", "reconciled"]),
    provider: z.enum(["windows_scm_wts", "linux_logind"]),
    observedAt: z.string().datetime(),
  })
  .strict();
