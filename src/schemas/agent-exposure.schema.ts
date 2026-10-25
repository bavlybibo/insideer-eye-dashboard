import { z } from "zod";

const softwareInventoryItemSchema = z.object({
  softwareId: z.string().min(8).max(256),
  vendor: z.string().max(300),
  name: z.string().min(1).max(300),
  version: z.string().max(160),
  architecture: z.string().max(80),
  scope: z.string().max(80),
  installSource: z.string().max(120),
  productCodeCpe: z.string().max(500).nullable().optional(),
  endOfSupportStatus: z.string().max(120).nullable().optional(),
  observedAt: z.string().datetime(),
}).strict();

export const softwareInventorySnapshotSchema = z.object({
  schemaVersion: z.literal("software-inventory-v1"),
  snapshotId: z.string().min(8).max(240),
  deviceId: z.string().min(8).max(240),
  observedAt: z.string().datetime(),
  items: z.array(softwareInventoryItemSchema).max(1500),
}).strict();

const huntingValueSchema = z.union([
  z.string().max(1000), z.number(), z.boolean(),
  z.array(z.union([z.string().max(1000), z.number(), z.boolean()])).max(100),
]);

export const huntingQuerySchema = z.object({
  table: z.string().min(1).max(80),
  timeRangeHours: z.number().int().min(1).max(168).default(24),
  filters: z.array(z.object({
    field: z.string().min(1).max(100),
    operator: z.enum(["eq", "neq", "contains", "in", "gte", "lte"]),
    value: huntingValueSchema,
  }).strict()).max(12).default([]),
  project: z.array(z.string().min(1).max(100)).max(24).default([]),
  limit: z.number().int().min(1).max(500).default(100),
  actor: z.string().max(200).optional(),
}).strict();

export const causalityRouteParamsSchema = z.object({
  causalityId: z.string().min(4).max(256),
});
