import { z } from "zod";

const sessionPresenceFields = {
  schemaVersion: z.literal("1.0"),
  sessionId: z.number().int().nonnegative().max(1_000_000),
  userSidHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  resolvedUser: z.string().min(1).max(320).optional(),
  connectionState: z.enum(["active", "connected", "connect_query", "shadow", "disconnected", "idle", "reset", "down", "init", "unknown"]),
  lockState: z.enum(["locked", "unlocked", "unknown"]),
  startedAt: z.string().datetime().optional(),
  lastTransitionAt: z.string().datetime(),
  observedAt: z.string().datetime(),
};

export const endpointSessionPresenceSchema = z.discriminatedUnion("provider", [
  z.object({
    ...sessionPresenceFields,
    provider: z.literal("windows_scm_wts"),
    providerState: z.enum(["native_event_reconciled", "reconciled"]),
    sessionType: z.enum(["console", "rdp", "other"]),
  }).strict(),
  z.object({
    ...sessionPresenceFields,
    provider: z.literal("linux_logind"),
    providerState: z.literal("observed"),
    sessionType: z.enum(["console", "other"]),
  }).strict(),
]);
