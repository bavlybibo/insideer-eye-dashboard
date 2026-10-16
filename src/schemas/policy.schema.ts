import { z, type ZodType } from "zod";

import { entityScopeSchema, routeEntityIdSchema, versionedResourceSchema } from "@/schemas/common.schema";

export const policyModeSchema = z.enum([
  "disabled",
  "monitor",
  "warn",
  "approval-required",
  "block",
  "external-engine-managed",
]);

export const policyScopeSchema = z.object({
  type: z.enum(["organization", "department", "user", "device", "group"]),
  label: z.string().min(1),
  entityCount: z.number().int().nonnegative(),
});

export type PolicyConditionRuleInput = {
  field:
    | "department"
    | "user"
    | "group"
    | "device"
    | "deviceOwnership"
    | "operatingSystem"
    | "location"
    | "environment"
    | "businessService"
    | "riskScore"
    | "agentStatus"
    | "networkStatus"
    | "timeSchedule";
  comparator: string;
  value: unknown;
  include: boolean;
};

export type PolicyConditionGroupInput = {
  id: string;
  operator: "and" | "or";
  negate: boolean;
  rules: Array<PolicyConditionRuleInput | PolicyConditionGroupInput>;
};

const policyConditionRuleSchema: ZodType<PolicyConditionRuleInput> = z.object({
  field: z.enum([
    "department",
    "user",
    "group",
    "device",
    "deviceOwnership",
    "operatingSystem",
    "location",
    "environment",
    "businessService",
    "riskScore",
    "agentStatus",
    "networkStatus",
    "timeSchedule",
  ]),
  comparator: z.string().min(1),
  value: z.unknown(),
  include: z.boolean().default(true),
});

export const policyConditionSchema: ZodType<PolicyConditionGroupInput> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    operator: z.enum(["and", "or"]),
    negate: z.boolean().default(false),
    rules: z.array(z.union([policyConditionRuleSchema, policyConditionSchema])),
  }),
);

export const policyExceptionSchema = entityScopeSchema.extend({
  id: z.string().min(1),
  title: z.string().min(1),
  target: z.string().min(1),
  reason: z.string().min(1),
  requestedBy: z.string().min(1),
  expiresAt: z.string().min(1),
  status: z.enum(["active", "pending", "expired"]),
}).passthrough();

export const policySchema = entityScopeSchema.merge(versionedResourceSchema).extend({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  status: z.enum([
    "draft",
    "in-review",
    "approved",
    "scheduled",
    "deploying",
    "partially-applied",
    "applied",
    "failed",
    "rolled-back",
    "retired",
    "active",
    "paused",
    "archived",
  ]),
  version: z.string().min(1),
  owner: z.string().min(1),
  source: z.enum(["insideer-eye", "external-engine"]),
  scope: z.array(policyScopeSchema),
  controls: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string(),
    category: z.enum([
      "device-security",
      "data-protection",
      "application-control",
      "network-rules",
      "identity-rules",
    ]),
    mode: policyModeSchema,
    engineCapability: z.string().min(1),
    externalControlId: z.string().optional(),
  })),
  exceptions: z.array(policyExceptionSchema),
}).passthrough();

export const createPolicyInputSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  templateId: z.string().optional(),
  scope: z.array(policyScopeSchema).min(1),
  conditionRoot: policyConditionSchema.optional(),
});

export const updatePolicyInputSchema = createPolicyInputSchema.partial().extend({
  revision: z.number().int().positive(),
  status: policySchema.shape.status.optional(),
});

export const policyRouteParamsSchema = z.object({ policyId: routeEntityIdSchema });
