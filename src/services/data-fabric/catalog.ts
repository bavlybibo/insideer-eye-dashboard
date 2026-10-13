import type { CanonicalEventKind, IntegrationTemplate, OcsfEventClass } from "@/types/data-fabric";

export const OCSF_MAPPING_VERSION = "insideer-ocsf-0.62.0" as const;
export const OCSF_SCHEMA_TARGET = "1.x" as const;

export const OCSF_CLASSES: Record<CanonicalEventKind, OcsfEventClass> = {
  authentication: { classUid: 3002, className: "Authentication", categoryUid: 3, categoryName: "Identity & Access Management" },
  account_change: { classUid: 3001, className: "Account Change", categoryUid: 3, categoryName: "Identity & Access Management" },
  network_activity: { classUid: 4001, className: "Network Activity", categoryUid: 4, categoryName: "Network Activity" },
  dns_activity: { classUid: 4003, className: "DNS Activity", categoryUid: 4, categoryName: "Network Activity" },
  api_activity: { classUid: 6003, className: "API Activity", categoryUid: 6, categoryName: "Application Activity" },
  vulnerability_finding: { classUid: 2002, className: "Vulnerability Finding", categoryUid: 2, categoryName: "Findings" },
  detection_finding: { classUid: 2004, className: "Detection Finding", categoryUid: 2, categoryName: "Findings" },
  incident_finding: { classUid: 2005, className: "Incident Finding", categoryUid: 2, categoryName: "Findings" },
  service_management: { classUid: 6003, className: "API Activity", categoryUid: 6, categoryName: "Application Activity" },
  other: { classUid: 0, className: "Unknown", categoryUid: 0, categoryName: "Unknown" },
};

export const INTEGRATION_TEMPLATES: readonly IntegrationTemplate[] = [
  { kind: "entra", label: "Microsoft Entra ID", description: "Sign-in and directory audit activity through Microsoft Graph.", direction: "ingest", transports: ["poll"], defaultTransport: "poll", mappingProfiles: ["entra.signin", "entra.audit"], capabilities: ["authentication", "account_change"], secretRequirement: "oauth_bearer", liveAdapter: true },
  { kind: "microsoft_365", label: "Microsoft 365 Defender", description: "Security incidents and findings through Microsoft Graph Security.", direction: "ingest", transports: ["poll"], defaultTransport: "poll", mappingProfiles: ["m365.security.incidents", "m365.security.alerts"], capabilities: ["incident_finding", "detection_finding"], secretRequirement: "oauth_bearer", liveAdapter: true },
  { kind: "okta", label: "Okta", description: "Near-real-time identity activity from the Okta System Log API.", direction: "ingest", transports: ["poll"], defaultTransport: "poll", mappingProfiles: ["okta.system_log"], capabilities: ["authentication", "account_change"], secretRequirement: "bearer", liveAdapter: true },
  { kind: "google_workspace", label: "Google Workspace", description: "Admin audit activity through the Admin SDK Reports API.", direction: "ingest", transports: ["poll"], defaultTransport: "poll", mappingProfiles: ["google.admin.activities"], capabilities: ["authentication", "api_activity"], secretRequirement: "oauth_bearer", liveAdapter: true },
  { kind: "dns", label: "DNS", description: "DNS resolver events forwarded by a trusted collector or webhook.", direction: "ingest", transports: ["http_push", "webhook"], defaultTransport: "http_push", mappingProfiles: ["ocsf.dns_activity"], capabilities: ["dns_activity"], secretRequirement: "webhook_token", liveAdapter: true },
  { kind: "firewall", label: "Firewall", description: "Firewall connection metadata forwarded as bounded network activity.", direction: "ingest", transports: ["http_push", "webhook"], defaultTransport: "http_push", mappingProfiles: ["ocsf.network_activity.firewall"], capabilities: ["network_activity"], secretRequirement: "webhook_token", liveAdapter: true },
  { kind: "proxy", label: "Proxy", description: "Proxy metadata normalized to network/application activity without packet content.", direction: "ingest", transports: ["http_push", "webhook"], defaultTransport: "http_push", mappingProfiles: ["ocsf.network_activity.proxy"], capabilities: ["network_activity", "api_activity"], secretRequirement: "webhook_token", liveAdapter: true },
  { kind: "syslog", label: "Syslog gateway", description: "HTTPS gateway for external RFC5424/syslog collectors; this web process does not open UDP/TCP listeners.", direction: "ingest", transports: ["http_push"], defaultTransport: "http_push", mappingProfiles: ["syslog.canonical"], capabilities: ["network_activity", "authentication", "other"], secretRequirement: "webhook_token", liveAdapter: true },
  { kind: "webhook", label: "Generic webhook", description: "Authenticated canonical event ingestion for third-party products.", direction: "ingest", transports: ["webhook"], defaultTransport: "webhook", mappingProfiles: ["insideer.canonical.webhook"], capabilities: ["authentication", "network_activity", "findings"], secretRequirement: "webhook_token", liveAdapter: true },
  { kind: "servicenow", label: "ServiceNow", description: "Governed outbound records through the ServiceNow Table API.", direction: "egress", transports: ["export"], defaultTransport: "export", mappingProfiles: ["servicenow.table"], capabilities: ["service_management"], secretRequirement: "oauth_bearer", liveAdapter: true },
  { kind: "jira", label: "Jira Cloud", description: "Governed issue creation through Jira Cloud REST API.", direction: "egress", transports: ["export"], defaultTransport: "export", mappingProfiles: ["jira.issue"], capabilities: ["service_management"], secretRequirement: "oauth_bearer", liveAdapter: true },
  { kind: "siem_export", label: "SIEM export", description: "OCSF/canonical JSON event export to an allow-listed HTTPS destination.", direction: "egress", transports: ["export"], defaultTransport: "export", mappingProfiles: ["ocsf.export", "canonical.export"], capabilities: ["event_export"], secretRequirement: "hmac", liveAdapter: true },
  { kind: "vulnerability", label: "Vulnerability provider", description: "Vulnerability findings supplied through a governed canonical webhook contract.", direction: "ingest", transports: ["webhook", "http_push"], defaultTransport: "webhook", mappingProfiles: ["ocsf.vulnerability_finding"], capabilities: ["vulnerability_finding"], secretRequirement: "webhook_token", liveAdapter: true },
] as const;

export function templateForKind(kind: IntegrationTemplate["kind"]) {
  return INTEGRATION_TEMPLATES.find((item) => item.kind === kind);
}
