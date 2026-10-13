import { z } from "zod";

export const networkRiskLevelSchema = z.enum([
  "critical",
  "high",
  "medium",
  "low",
]);

export const networkServiceStatusSchema = z.enum([
  "operational",
  "degraded",
  "unavailable",
]);

export const networkDecisionCategorySchema = z.enum([
  "critical",
  "approval",
  "recommended",
  "resolved",
]);
