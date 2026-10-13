import type { EntityScope } from "@/types/tenancy";

export type IntegrationKind =
  | "entra"
  | "microsoft_365"
  | "okta"
  | "google_workspace"
  | "dns"
  | "firewall"
  | "proxy"
  | "syslog"
  | "webhook"
  | "servicenow"
  | "jira"
  | "siem_export"
  | "vulnerability";

export type IntegrationDirection = "ingest" | "egress" | "bidirectional";
export type IntegrationTransport = "poll" | "webhook" | "http_push" | "export";
export type IntegrationState = "draft" | "enabled" | "disabled" | "degraded" | "error";
export type IntegrationHealth = "healthy" | "no_data" | "degraded" | "error" | "not_configured";
export type SecretReference = `env:${string}` | `external:${string}`;

export type OcsfEventClass = {
  classUid: number;
  className: string;
  categoryUid: number;
  categoryName: string;
};

export type CanonicalEventKind =
  | "authentication"
  | "account_change"
  | "network_activity"
  | "dns_activity"
  | "api_activity"
  | "detection_finding"
  | "incident_finding"
  | "vulnerability_finding"
  | "service_management"
  | "other";

export type CanonicalSecurityEvent = EntityScope & {
  id: string;
  connectorId: string;
  sourceEventId: string;
  sourceKind: IntegrationKind;
  kind: CanonicalEventKind;
  observedAt: string;
  ingestedAt: string;
  severity: "unknown" | "informational" | "low" | "medium" | "high" | "critical";
  status?: "success" | "failure" | "unknown";
  actor?: { userId?: string; username?: string; email?: string; ip?: string };
  device?: { id?: string; hostname?: string; ip?: string };
  source?: { ip?: string; port?: number; hostname?: string };
  destination?: { ip?: string; port?: number; hostname?: string; domain?: string };
  finding?: { title?: string; cveId?: string; techniqueIds?: string[] };
  message?: string;
  labels: string[];
  ocsf: OcsfEventClass & { activityId?: number; activityName?: string; typeUid?: number; version: string };
  provenance: {
    sourceProduct: string;
    sourceApi?: string;
    sourcePayloadSha256: string;
    mappingProfile: string;
    mappingVersion: string;
    rawRetention: "hash_only" | "selected_fields";
  };
  selectedFields?: Record<string, string | number | boolean | null>;
};

export type IntegrationConnector = EntityScope & {
  id: string;
  name: string;
  kind: IntegrationKind;
  direction: IntegrationDirection;
  transport: IntegrationTransport;
  state: IntegrationState;
  health: IntegrationHealth;
  baseUrl?: string;
  secretRef?: SecretReference;
  tokenSha256?: string;
  scheduleMinutes?: number;
  mappingProfile: string;
  rawRetention: "hash_only" | "selected_fields";
  settings: Record<string, string | number | boolean>;
  cursor?: string;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  lastEventAt?: string;
  lastError?: string;
  eventsIngested: number;
  deliveriesSucceeded: number;
  deliveriesFailed: number;
  nextSyncAt?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type IntegrationTemplate = {
  kind: IntegrationKind;
  label: string;
  description: string;
  direction: IntegrationDirection;
  transports: IntegrationTransport[];
  defaultTransport: IntegrationTransport;
  mappingProfiles: string[];
  capabilities: string[];
  secretRequirement: "none" | "bearer" | "oauth_bearer" | "webhook_token" | "hmac";
  liveAdapter: boolean;
};

export type IntegrationWorkspace = {
  connectors: IntegrationConnector[];
  templates: IntegrationTemplate[];
  eventSummary: {
    total: number;
    last24h: number;
    lastEventAt?: string;
    byKind: Array<{ kind: CanonicalEventKind; count: number }>;
  };
  deliverySummary: { queued: number; succeeded: number; failed: number };
  observability: {
    securityDataModel: "OCSF";
    platformTelemetry: "OpenTelemetry";
    otelConfigured: boolean;
    otlpEndpointConfigured: boolean;
    traces: "external-sdk" | "not_configured";
    metrics: "external-sdk" | "not_configured";
    logs: "structured-json" | "external-sdk" | "not_configured";
  };
};

export type IntegrationCreateInput = {
  name: string;
  kind: IntegrationKind;
  transport?: IntegrationTransport;
  baseUrl?: string;
  secretRef?: SecretReference;
  webhookToken?: string;
  scheduleMinutes?: number;
  mappingProfile?: string;
  rawRetention?: "hash_only" | "selected_fields";
  settings?: Record<string, string | number | boolean>;
};

export type IntegrationUpdateInput = {
  expectedVersion: number;
  name?: string;
  baseUrl?: string;
  secretRef?: SecretReference;
  scheduleMinutes?: number;
  mappingProfile?: string;
  rawRetention?: "hash_only" | "selected_fields";
  settings?: Record<string, string | number | boolean>;
};

export type IntegrationActionInput =
  | { action: "enable" | "disable" | "sync" | "test"; expectedVersion: number; reason: string }
  | { action: "rotate_webhook_token"; expectedVersion: number; reason: string; webhookToken: string };

export type GenericInboundEvent = {
  sourceEventId: string;
  observedAt: string;
  kind: CanonicalEventKind;
  severity?: CanonicalSecurityEvent["severity"];
  status?: CanonicalSecurityEvent["status"];
  actor?: CanonicalSecurityEvent["actor"];
  device?: CanonicalSecurityEvent["device"];
  source?: CanonicalSecurityEvent["source"];
  destination?: CanonicalSecurityEvent["destination"];
  finding?: CanonicalSecurityEvent["finding"];
  message?: string;
  labels?: string[];
  selectedFields?: Record<string, string | number | boolean | null>;
};

export type IntegrationDelivery = EntityScope & {
  id: string;
  connectorId: string;
  kind: "servicenow_record" | "jira_issue" | "siem_event_batch";
  state: "queued" | "delivering" | "succeeded" | "failed";
  attempts: number;
  payload: Record<string, unknown>;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;
};
