import { z } from "zod";

const kindSchema = z.enum([
  "entra",
  "microsoft_365",
  "okta",
  "google_workspace",
  "dns",
  "firewall",
  "proxy",
  "syslog",
  "webhook",
  "servicenow",
  "jira",
  "siem_export",
  "vulnerability",
]);
const transportSchema = z.enum(["poll", "webhook", "http_push", "export"]);
const secretRefSchema = z.templateLiteral([
  z.enum(["env", "external"]),
  ":",
  z.string().regex(/^[A-Za-z0-9_.:/-]{1,160}$/),
]);
const settingsSchema = z
  .record(z.string(), z.union([z.string().max(1000), z.number().finite(), z.boolean()]))
  .default({});
const safeUrl = z
  .string()
  .url()
  .max(2048)
  .refine((value) => ["https:", "http:"].includes(new URL(value).protocol), "Only HTTP(S) URLs are supported.");

export const integrationCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    kind: kindSchema,
    transport: transportSchema.optional(),
    baseUrl: safeUrl.optional(),
    secretRef: secretRefSchema.optional(),
    webhookToken: z.string().min(24).max(512).optional(),
    scheduleMinutes: z.number().int().min(5).max(1440).optional(),
    mappingProfile: z.string().trim().min(2).max(80).optional(),
    rawRetention: z.enum(["hash_only", "selected_fields"]).optional(),
    settings: settingsSchema.optional(),
  })
  .strict();

export const integrationUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    name: z.string().trim().min(2).max(120).optional(),
    baseUrl: safeUrl.optional(),
    secretRef: secretRefSchema.optional(),
    scheduleMinutes: z.number().int().min(5).max(1440).optional(),
    mappingProfile: z.string().trim().min(2).max(80).optional(),
    rawRetention: z.enum(["hash_only", "selected_fields"]).optional(),
    settings: settingsSchema.optional(),
  })
  .strict();

export const integrationActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.enum(["enable", "disable", "sync", "test"]),
      expectedVersion: z.number().int().positive(),
      reason: z.string().trim().min(4).max(1000),
    })
    .strict(),
  z
    .object({
      action: z.literal("rotate_webhook_token"),
      expectedVersion: z.number().int().positive(),
      reason: z.string().trim().min(4).max(1000),
      webhookToken: z.string().min(24).max(512),
    })
    .strict(),
]);

const boundedText = z.string().trim().max(1024).optional();
const selectedFields = z
  .record(z.string().max(80), z.union([z.string().max(2048), z.number().finite(), z.boolean(), z.null()]))
  .optional();
export const genericInboundEventSchema = z
  .object({
    sourceEventId: z.string().trim().min(1).max(300),
    observedAt: z.string().datetime(),
    kind: z.enum([
      "authentication",
      "account_change",
      "network_activity",
      "dns_activity",
      "api_activity",
      "detection_finding",
      "incident_finding",
      "vulnerability_finding",
      "service_management",
      "other",
    ]),
    severity: z.enum(["unknown", "informational", "low", "medium", "high", "critical"]).optional(),
    status: z.enum(["success", "failure", "unknown"]).optional(),
    actor: z
      .object({
        userId: boundedText,
        username: boundedText,
        email: z.string().email().max(320).optional(),
        ip: boundedText,
      })
      .strict()
      .optional(),
    device: z.object({ id: boundedText, hostname: boundedText, ip: boundedText }).strict().optional(),
    source: z
      .object({ ip: boundedText, port: z.number().int().min(0).max(65535).optional(), hostname: boundedText })
      .strict()
      .optional(),
    destination: z
      .object({
        ip: boundedText,
        port: z.number().int().min(0).max(65535).optional(),
        hostname: boundedText,
        domain: boundedText,
      })
      .strict()
      .optional(),
    finding: z
      .object({
        title: boundedText,
        cveId: z
          .string()
          .regex(/^CVE-\d{4}-\d{4,}$/i)
          .optional(),
        techniqueIds: z.array(z.string().max(40)).max(32).optional(),
      })
      .strict()
      .optional(),
    message: z.string().max(4096).optional(),
    labels: z.array(z.string().trim().min(1).max(100)).max(32).optional(),
    selectedFields,
  })
  .strict();
export const genericInboundBatchSchema = z
  .object({ events: z.array(genericInboundEventSchema).min(1).max(500) })
  .strict();

export const integrationExportSchema = z
  .object({
    connectorId: z.string().min(1).max(160),
    format: z.enum(["canonical_json", "ocsf_json"]).default("ocsf_json"),
    since: z.string().datetime().optional(),
    limit: z.number().int().min(1).max(1000).default(250),
    reason: z.string().trim().min(4).max(1000),
  })
  .strict();

export const serviceManagementDeliverySchema = z
  .object({
    title: z.string().trim().min(3).max(240),
    description: z.string().trim().min(1).max(12000),
    sourceCaseId: z.string().trim().max(160).optional(),
    sourceIncidentId: z.string().trim().max(160).optional(),
    reason: z.string().trim().min(4).max(1000),
  })
  .strict();
