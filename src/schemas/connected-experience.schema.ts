import { z } from "zod";

export const controlPlaneHeartbeatReceiptSchema = z.object({
  schemaVersion: z.literal("1.1"),
  protocol: z.literal("authority-bound-v2"),
  receiptId: z.string().min(1).max(160),
  heartbeatId: z.string().min(8).max(200),
  correlationId: z.string().min(8).max(200),
  authorityVersion: z.literal("1.5"),
  authorityBundleSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  receivedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
}).strict();

const deltaUpsertsSchema = z.object({
  tickets: z.array(z.unknown()).max(500),
  messages: z.array(z.unknown()).max(500),
  remoteSupportSessions: z.array(z.unknown()).max(500),
}).strict();
const deltaRemovalsSchema = z.object({
  ticketIds: z.array(z.string().min(1).max(240)).max(500),
  messageIds: z.array(z.string().min(1).max(240)).max(500),
  remoteSupportSessionIds: z.array(z.string().min(1).max(240)).max(500),
}).strict();

export const agentSupportDeltaEnvelopeSchema = z.object({
  schemaVersion: z.literal("2.0"),
  transport: z.literal("support-delta-v2"),
  correlationId: z.string().min(8).max(200),
  authorityVersion: z.literal("1.5"),
  authorityBundleSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  continuity: z.enum(["continuous", "snapshot_required"]),
  resetReason: z.enum(["initial_snapshot", "malformed_cursor", "expired_cursor", "future_cursor"]).optional(),
  cursor: z.string().regex(/^\d+$/u),
  serverTime: z.string().datetime(),
  hasMore: z.boolean(),
  upserts: deltaUpsertsSchema,
  removals: deltaRemovalsSchema,
  remoteSupportAvailable: z.boolean(),
  remoteSupportProvider: z.string().min(1).max(160),
}).strict();
