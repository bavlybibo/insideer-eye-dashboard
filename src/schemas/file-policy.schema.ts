import { z } from "zod";

import { filePolicyActions, filePolicyConditionKinds, filePolicyStates } from "@/types/file-policy";

const conditionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  kind: z.enum(filePolicyConditionKinds),
  values: z.array(z.string().trim().min(1).max(512)).min(1).max(64),
}).strict();

export const filePolicyWriteSchema = z.object({
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(2000),
  state: z.enum(filePolicyStates),
  mode: z.enum(["preview", "enforce"]),
  conditions: z.array(conditionSchema).min(1).max(12),
  action: z.enum(filePolicyActions),
  priority: z.number().int().min(1).max(1000),
  endpointIds: z.array(z.string().trim().min(1).max(200)).max(500).default([]),
  reason: z.string().trim().min(10).max(2000),
  expectedRevision: z.number().int().positive().optional(),
}).strict();

