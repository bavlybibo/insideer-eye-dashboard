import { z } from "zod";

import { routeEntityIdSchema } from "@/schemas/common.schema";
import { networkRiskLevelSchema } from "@/schemas/network-foundation.schema";

export const createNetworkInvestigationInputSchema = z.object({
  title: z.string().trim().min(3).max(180),
  summary: z.string().trim().min(3).max(2000),
  connectionIds: z.array(routeEntityIdSchema).min(1).max(100),
  ownerId: routeEntityIdSchema.optional(),
  priority: networkRiskLevelSchema,
});

export const updateNetworkInvestigationInputSchema = z
  .object({
    status: z
      .enum([
        "new",
        "investigating",
        "awaiting_approval",
        "contained",
        "monitoring",
        "resolved",
        "false_positive",
        "accepted_risk",
      ])
      .optional(),
    priority: networkRiskLevelSchema.optional(),
    owner: z.string().trim().min(1).max(180).nullable().optional(),
    analystNote: z.string().trim().min(3).max(4000).optional(),
    reason: z.string().trim().min(8).max(2000),
  })
  .refine(
    (value: {
      status?: unknown;
      priority?: unknown;
      owner?: unknown;
      analystNote?: unknown;
    }) =>
      value.status !== undefined ||
      value.priority !== undefined ||
      value.owner !== undefined ||
      value.analystNote !== undefined,
    "At least one investigation field must be updated.",
  );

export const networkExportRequestSchema = z.object({
  format: z.enum(["csv", "json"]),
  search: z.string().trim().max(500).optional(),
  filters: z.record(z.string(), z.string()).optional(),
  reason: z.string().trim().min(8).max(2000),
  requestedAt: z.string().min(1),
});

export const networkSensorActionInputSchema = z.object({
  action: z.enum(["test_connection", "reconnect", "disable"]),
  reason: z.string().trim().min(8).max(2000),
  requestedAt: z.string().min(1),
});

export const networkActionRequestSchema = z.object({
  action: z.enum([
    "request_block",
    "request_isolation",
    "accept_risk",
    "request_allowlist",
  ]),
  connectionId: routeEntityIdSchema.optional(),
  domainId: routeEntityIdSchema.optional(),
  deviceId: routeEntityIdSchema.optional(),
  reason: z.string().trim().min(8).max(2000),
  ticketId: z.string().trim().max(200).optional(),
  approvalPolicyId: z.string().trim().max(200).optional(),
  idempotencyKey: z.string().min(8).max(200),
  requestedAt: z.string().min(1),
});

export const networkConnectionParamsSchema = z.object({
  connectionId: routeEntityIdSchema,
});
export const networkDomainParamsSchema = z.object({
  domainId: routeEntityIdSchema,
});
export const networkSensorParamsSchema = z.object({
  sensorId: routeEntityIdSchema,
});
export const networkInvestigationParamsSchema = z.object({
  investigationId: routeEntityIdSchema,
});
