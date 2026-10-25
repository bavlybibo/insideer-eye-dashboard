import { z } from "zod";
import {
  remoteSupportAccessLevels,
  supportDeliveryStates,
  supportMessageKinds,
  supportMessageRoles,
  supportPriorities,
  supportResolutionCodes,
  supportTeams,
} from "@/types/support";

const supportTicketCreateV1Schema = z.object({
  schemaVersion: z.literal("1.0"),
  category: z.string().trim().min(2).max(80),
  title: z.string().trim().min(3).max(240),
  initialMessage: z.string().trim().min(1).max(4000),
  createdAt: z.string().datetime(),
}).strict();

const supportDiagnosticSummarySchema = z.object({
  capturedAt: z.string().datetime(),
  hostname: z.string().trim().min(1).max(255),
  osName: z.string().trim().min(1).max(255),
  agentVersion: z.string().trim().min(1).max(80),
  connectionState: z.string().trim().min(1).max(80),
  uptimeSeconds: z.number().int().nonnegative(),
}).strict();

const supportTicketCreateV11Schema = z.object({
  schemaVersion: z.literal("1.1"),
  category: z.string().trim().min(2).max(80),
  title: z.string().trim().min(3).max(240),
  initialMessage: z.string().trim().min(1).max(4000),
  impact: z.enum(["question", "work_continuing", "work_seriously_affected", "cannot_work"]),
  includeDiagnostics: z.boolean(),
  diagnosticSummary: supportDiagnosticSummarySchema.optional(),
  createdAt: z.string().datetime(),
}).strict().superRefine((value, context) => {
  if (value.includeDiagnostics !== Boolean(value.diagnosticSummary)) {
    context.addIssue({
      code: "custom",
      path: ["diagnosticSummary"],
      message: "diagnosticSummary must be present exactly when includeDiagnostics is true.",
    });
  }
});

export const supportTicketCreateSchema = z.union([supportTicketCreateV1Schema, supportTicketCreateV11Schema]);

export const supportMessageCreateSchema = z.object({
  schemaVersion: z.literal("1.0"),
  ticketId: z.string().min(8).max(200),
  body: z.string().trim().min(1).max(4000),
  createdAt: z.string().datetime(),
}).strict();

export const supportReceiptSchema = z.object({
  schemaVersion: z.literal("1.0"),
  messageId: z.string().min(8).max(200),
  state: z.enum(supportDeliveryStates),
  observedAt: z.string().datetime(),
  reply: z.string().trim().max(4000).optional(),
}).strict();

export const operatorSupportMessageSchema = z.object({
  ticketId: z.string().min(8).max(200),
  body: z.string().trim().min(1).max(4000),
  senderRole: z.enum(supportMessageRoles).refine((value) => value === "it_support" || value === "security_team"),
  kind: z.enum(supportMessageKinds).default("chat"),
  requiresAcknowledgement: z.boolean().default(false),
  quickReplies: z.array(z.string().trim().min(1).max(160)).max(6).default([]),
  relatedEventId: z.string().max(200).optional(),
}).strict();

export const operatorRemoteSupportCreateSchema = z.object({
  ticketId: z.string().min(8).max(200),
  reason: z.string().trim().min(10).max(1000),
}).strict();

export const remoteSupportActionSchema = z.object({
  schemaVersion: z.literal("1.0"),
  action: z.enum(["allow_view", "decline", "allow_control", "allow_elevation", "pause", "resume", "end"]),
  accessLevel: z.enum(remoteSupportAccessLevels).optional(),
  observedAt: z.string().datetime(),
}).strict();

export const operatorRemoteSupportActionSchema = z.object({
  action: z.enum(["request_control", "request_elevation", "end"]),
  reason: z.string().trim().min(3).max(1000),
}).strict();

export const supportPrioritySchema = z.enum(supportPriorities);

export const supportAssignmentSchema = z.object({
  assignedTeam: z.enum(supportTeams),
  assigneeIamUserId: z.string().min(4).max(200).optional(),
}).strict();

export const supportInternalNoteSchema = z.object({
  body: z.string().trim().min(1).max(8000),
}).strict();

export const supportLifecycleSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["triage", "start_progress", "wait_employee", "wait_it"]) }).strict(),
  z.object({ action: z.literal("resolve"), resolutionCode: z.enum(supportResolutionCodes), resolutionSummary: z.string().trim().min(3).max(2000) }).strict(),
  z.object({ action: z.literal("reopen"), reason: z.string().trim().min(3).max(1000) }).strict(),
  z.object({ action: z.literal("escalate"), reason: z.string().trim().min(3).max(1000), targetTeam: z.enum(supportTeams) }).strict(),
  z.object({ action: z.literal("close") }).strict(),
]);

export const supportTicketRouteParamsSchema = z.object({
  ticketId: z.string().min(8).max(200),
}).strict();

export const remoteSupportSessionRouteParamsSchema = z.object({
  sessionId: z.string().min(8).max(200),
}).strict();

export const supportQueueQuerySchema = z.object({
  filter: z.enum(["all", "needs_it", "needs_employee", "urgent", "remote", "awaiting_read", "unassigned", "sla_risk"]).default("all"),
  query: z.string().trim().max(160).default(""),
  cursor: z.string().max(1024).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const supportTicketDetailQuerySchema = z.object({
  messageCursor: z.string().max(1024).optional(),
  messageLimit: z.coerce.number().int().min(1).max(200).default(80),
}).strict();
