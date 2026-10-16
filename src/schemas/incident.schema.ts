import { z } from "zod";

import { entityScopeSchema, routeEntityIdSchema } from "@/schemas/common.schema";

export const incidentSchema = entityScopeSchema.extend({
  id: z.string().min(1),
  title: z.string().min(1),
  severity: z.enum(["critical", "high", "medium", "low"]),
  priority: z.enum(["p1", "p2", "p3", "p4"]),
  status: z.enum(["new", "investigating", "contained", "monitoring", "resolved", "false-positive"]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  assignee: z.string().min(1),
  confidence: z.number().min(0).max(100),
  affectedUsers: z.number().int().nonnegative(),
  affectedDevices: z.number().int().nonnegative(),
}).passthrough();

export const incidentActionRequestSchema = z.object({
  action: z.enum([
    "assign",
    "start-investigation",
    "contain",
    "monitor",
    "resolve",
    "false-positive",
    "isolate-devices",
    "revoke-sessions",
    "collect-evidence",
  ]),
  incidentId: z.string().min(1),
  note: z.string().trim().max(4000).optional(),
  assignee: z.string().trim().max(200).optional(),
  idempotencyKey: z.string().uuid().optional(),
});

export const incidentRouteParamsSchema = z.object({ incidentId: routeEntityIdSchema });
