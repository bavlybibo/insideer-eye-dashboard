import { z } from "zod";

export const iamAssignmentPreviewSchema = z.object({
  subjectType: z.enum(["PRINCIPAL", "GROUP"]),
  subjectId: z.string().trim().min(1).max(200),
  roleId: z.string().trim().min(1).max(200),
  scopeType: z.enum(["TENANT", "ORGANIZATION", "ENVIRONMENT"]),
  organizationId: z.string().trim().min(1).max(200).optional(),
  environmentId: z.string().trim().min(1).max(200).optional(),
}).superRefine((value, context) => {
  if (value.scopeType !== "TENANT" && !value.organizationId) {
    context.addIssue({ code: "custom", path: ["organizationId"], message: "Organization scope is required." });
  }
  if (value.scopeType === "ENVIRONMENT" && !value.environmentId) {
    context.addIssue({ code: "custom", path: ["environmentId"], message: "Environment scope is required." });
  }
});
