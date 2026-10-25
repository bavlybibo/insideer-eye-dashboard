import { z } from "zod";

export const providerModeSchema = z.enum(["demo", "api"]);
export const dataFreshnessKindSchema = z.enum(["simulated", "observed"]);

export const providerRuntimeMetadataSchema = z.object({
  providerMode: providerModeSchema,
  providerLabel: z.string().min(1),
  externalServiceConnected: z.boolean(),
  dataFreshnessKind: dataFreshnessKindSchema,
});
