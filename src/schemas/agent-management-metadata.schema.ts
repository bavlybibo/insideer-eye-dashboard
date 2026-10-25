import { z } from "zod";

const optionalText = (maximum: number) =>
  z.string().trim().max(maximum).transform((value) => value || undefined).optional();

export const agentManagementMetadataUpdateSchema = z.object({
  displayName: optionalText(160),
  alias: optionalText(120),
  assetLabel: optionalText(120),
  tags: z.array(z.string().trim().min(1).max(64)).max(32).transform((tags) => [...new Set(tags)]),
  notes: optionalText(2000),
  businessOwner: optionalText(200),
  team: optionalText(160),
  siteOverride: optionalText(160),
  businessCriticality: z.enum(["low", "standard", "high", "critical"]),
  expectedVersion: z.number().int().nonnegative(),
  updateReason: z.string().trim().min(10).max(500),
}).strict();
