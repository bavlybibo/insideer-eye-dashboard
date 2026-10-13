import { allowedClosureClassifications } from "@/config/incident-case-lifecycle";

import { z } from "zod";

const evidenceIds = z.array(z.string().min(1).max(180)).min(1).max(100);
const optionalEvidenceIds = z.array(z.string().min(1).max(180)).max(100).optional();
const expectedVersion = z.number().int().positive();
const reason = z.string().trim().min(3).max(4000);

export const incidentCaseActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update-case"),
    expectedVersion,
    ownerId: z.string().trim().min(1).max(200).nullable().optional(),
    severity: z.enum(["low", "medium", "high", "critical"]).optional(),
    phase: z.enum(["incident", "investigation", "response"]).optional(),
    reason,
    evidenceIds: optionalEvidenceIds,
  }).superRefine((value, ctx) => {
    if (value.ownerId === undefined && !value.severity && !value.phase) ctx.addIssue({ code: "custom", message: "At least one case field must change." });
    if ((value.severity || value.phase) && !value.evidenceIds?.length) ctx.addIssue({ code: "custom", message: "Severity or phase changes require evidence references." });
  }),
  z.object({ action: z.literal("add-collaborator"), expectedVersion, userId: z.string().min(1).max(200), role: z.enum(["contributor", "observer"]), reason }),
  z.object({ action: z.literal("remove-collaborator"), expectedVersion, userId: z.string().min(1).max(200), reason }),
  z.object({ action: z.literal("add-entry"), kind: z.enum(["comment", "analyst_note"]), body: z.string().trim().min(1).max(8000) }),
  z.object({ action: z.literal("bookmark-evidence"), evidenceId: z.string().min(1).max(180), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("remove-bookmark"), evidenceId: z.string().min(1).max(180) }),
  z.object({
    action: z.literal("record-decision"), expectedVersion,
    decisionType: z.enum(["scope", "severity", "containment", "disposition", "remediation", "recovery", "escalation"]),
    what: z.string().trim().min(3).max(2000), why: reason, evidenceIds,
    responseActionIds: z.array(z.string().min(1).max(180)).max(100).optional(),
  }),
  z.object({
    action: z.literal("set-containment"), expectedVersion,
    containmentState: z.enum(["none", "planned", "pending_approval", "in_progress", "contained", "verification_pending", "verified", "released", "failed"]),
    why: reason, evidenceIds, responseActionIds: z.array(z.string().min(1).max(180)).max(100).optional(),
  }),
  z.object({
    action: z.literal("close-case"), expectedVersion,
    closureReason: z.enum(["remediated", "false_positive", "benign_expected", "duplicate", "insufficient_evidence", "risk_accepted", "other"]),
    classification: z.enum(["confirmed_malicious", "confirmed_policy_violation", "benign_true_positive", "false_positive", "expected_activity", "inconclusive", "duplicate"]),
    rootCauseCategory: z.enum(["identity", "endpoint", "application", "network", "vulnerability", "policy", "user_action", "configuration", "unknown"]),
    rootCauseSummary: z.string().trim().min(3).max(4000), why: reason, evidenceIds,
    recoveryVerifiedAt: z.string().datetime().optional(),
  }).superRefine((value, ctx) => {
    if (!allowedClosureClassifications(value.closureReason).includes(value.classification)) {
      ctx.addIssue({ code: "custom", message: "Closure reason and classification are inconsistent." });
    }
    if (value.closureReason === "remediated" && !value.recoveryVerifiedAt) {
      ctx.addIssue({ code: "custom", message: "Remediated cases require a recovery verification timestamp." });
    }
  }),
  z.object({ action: z.literal("link-related-case"), expectedVersion, targetIncidentId: z.string().min(1).max(180), why: reason, evidenceIds }),
  z.object({ action: z.literal("merge-case"), expectedVersion, targetIncidentId: z.string().min(1).max(180), why: reason, evidenceIds }),
  z.object({
    action: z.literal("split-case"), expectedVersion,
    incidentIds: z.array(z.string().min(1).max(180)).min(1).max(50),
    title: z.string().trim().min(3).max(240), why: reason, evidenceIds,
  }),
]);
