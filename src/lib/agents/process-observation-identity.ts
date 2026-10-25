import { z } from "zod";

const positiveU64 = z.string().regex(/^[1-9][0-9]{0,19}$/).refine((value) => /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= BigInt("18446744073709551615"));
export const processObservationIdentitySchema = z.discriminatedUnion("platform", [
  z.object({
    schemaVersion: z.literal("2.0"), platform: z.literal("windows"),
    provider: z.literal("windows_process_inventory"), pid: z.number().int().min(1).max(4294967295),
    startIdentity: z.object({ kind: z.literal("observed_start_epoch_seconds"), value: positiveU64 }).strict(),
  }).strict(),
  z.object({
    schemaVersion: z.literal("2.0"), platform: z.literal("linux"),
    provider: z.literal("linux_procfs"), pid: z.number().int().min(1).max(4294967295),
    bootIdentity: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
    startIdentity: z.object({ kind: z.literal("proc_start_ticks"), value: positiveU64 }).strict(),
  }).strict(),
]);

export type ProcessObservationIdentity = z.infer<typeof processObservationIdentitySchema>;

export function linuxProcessObservationIdentity(metadata: Record<string, unknown>, pid: number | undefined) {
  if (metadata.providerIdentity !== "LINUX_AGENT") return undefined;
  const parsed = processObservationIdentitySchema.safeParse(metadata.processInstanceIdentity);
  return parsed.success && parsed.data.platform === "linux" && parsed.data.pid === pid ? parsed.data : undefined;
}
