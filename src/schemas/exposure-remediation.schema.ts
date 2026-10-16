import { z } from "zod";

const cve = z.string().trim().regex(/^CVE-\d{4}-\d{4,}$/i).transform((value) => value.toUpperCase());
const safeId = z.string().trim().min(2).max(220);
const reason = z.string().trim().min(8).max(1000);
const maintenanceWindow = z.object({ startAt: z.string().datetime(), endAt: z.string().datetime() }).strict();

export const exposureObjectiveCreateSchema = z.object({
  cveId: cve,
  ownerId: safeId.optional(),
  dueAt: z.string().datetime().optional(),
  maintenanceWindow: maintenanceWindow.optional(),
  reason,
}).strict().superRefine((value, context) => {
  if (!value.maintenanceWindow) return;
  const start = new Date(value.maintenanceWindow.startAt).getTime();
  const end = new Date(value.maintenanceWindow.endAt).getTime();
  if (start >= end) context.addIssue({ code: "custom", path: ["maintenanceWindow"], message: "Maintenance window start must precede end." });
  if (value.dueAt && end > new Date(value.dueAt).getTime()) context.addIssue({ code: "custom", path: ["maintenanceWindow", "endAt"], message: "Maintenance window must end by dueAt." });
});

export const exposureObjectiveActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_governance"), expectedVersion: z.number().int().positive(), ownerId: safeId, dueAt: z.string().datetime(),
    maintenanceWindow: maintenanceWindow.optional(), controlState: z.enum(["unknown", "none", "partial", "strong"]), compensatingControl: z.string().trim().max(1200).optional(), reason,
  }).strict(),
  z.object({
    action: z.enum(["defer", "risk_acceptance"]), expectedVersion: z.number().int().positive(), until: z.string().datetime(),
    compensatingControl: z.string().trim().max(1200).optional(), reason,
  }).strict(),
  z.object({ action: z.literal("create_campaign"), expectedVersion: z.number().int().positive(), patchId: safeId, reason }).strict(),
  z.object({ action: z.enum(["verify", "reopen"]), expectedVersion: z.number().int().positive(), reason }).strict(),
]);
