import { createHash } from "node:crypto";

import type { NormalizedTelemetryEvent, RuleMatch } from "@/types/insider-risk";

type RuleDefinition = {
  id: string;
  version: number;
  title: string;
  evaluate(
    event: NormalizedTelemetryEvent,
  ): Omit<
    RuleMatch,
    | "id"
    | "eventId"
    | "ruleId"
    | "ruleVersion"
    | "title"
    | "evaluatedAt"
    | "tenantId"
    | "organizationId"
    | "environmentId"
    | "simulated"
  > | null;
};

function stableId(prefix: string, ...parts: string[]) {
  return `${prefix}_${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 20)}`;
}

function approvedCloudDomains() {
  return new Set(
    (process.env.APPROVED_CLOUD_DOMAINS ?? "sharepoint.com,onedrive.com,googleusercontent.com")
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
}

function isAgentHelperNoise(event: NormalizedTelemetryEvent) {
  const process = event.process?.name?.toLowerCase() ?? "";
  const parent = event.process?.parentName?.toLowerCase() ?? "";
  return (
    ["powershell.exe", "pwsh.exe", "netstat.exe", "cmd.exe"].includes(process) && parent.includes("insideer-eye-agent")
  );
}

function sensitiveFile(event: NormalizedTelemetryEvent) {
  return event.file?.classification === "confidential" || event.file?.classification === "restricted";
}

const rules: RuleDefinition[] = [
  {
    id: "RULE-BULK-DIRECTORY-COPY",
    version: 1,
    title: "Burst file activity requires review",
    evaluate(event) {
      if (event.eventType !== "bulk_directory_copy") return null;
      return {
        severity: event.severity === "critical" ? "critical" : event.severity === "high" ? "high" : "medium",
        matchedConditions: ["eventType=bulk_directory_copy", `dataVolumeBytes=${event.dataVolumeBytes ?? "unknown"}`],
        explanation:
          "The endpoint Agent observed multiple file operations in one directory inside the configured policy window. Only file metadata and hashed paths were retained.",
        requiredEvidence: ["file-operation count", "hashed destination path", "user and device attribution"],
        riskContribution: event.severity === "critical" ? 52 : event.severity === "high" ? 38 : 24,
        dataCompleteness: event.userId && event.deviceId ? 92 : 68,
      };
    },
  },
  {
    id: "RULE-NATIVE-AGENT-ALERT",
    version: 1,
    title: "Native endpoint alert requires review",
    evaluate(event) {
      if (event.eventType !== "alert_raised") return null;
      if (event.severity === "informational" || event.severity === "low") return null;
      const title = typeof event.metadata.alertTitle === "string" ? event.metadata.alertTitle : "Native endpoint alert";
      const summary =
        typeof event.metadata.alertSummary === "string"
          ? event.metadata.alertSummary
          : "The connected endpoint Agent raised an explicit local rule alert.";
      return {
        severity: event.severity,
        matchedConditions: [
          "eventType=alert_raised",
          `alertTitle=${title}`,
          `alertCategory=${String(event.metadata.alertCategory ?? "endpoint")}`,
        ],
        explanation: summary,
        requiredEvidence: ["correlated source event", "Agent alert fingerprint", "user and device attribution"],
        riskContribution: event.severity === "critical" ? 60 : event.severity === "high" ? 44 : 28,
        dataCompleteness: event.userId && event.deviceId && event.metadata.alertFingerprint ? 96 : 74,
      };
    },
  },
  {
    id: "RULE-SENSITIVE-USB",
    version: 1,
    title: "Sensitive file activity correlated with removable media",
    evaluate(event) {
      if (event.eventType !== "file_copied" || !event.usb || !sensitiveFile(event)) return null;
      return {
        severity: event.file?.classification === "restricted" ? "critical" : "high",
        matchedConditions: [
          `eventType=${event.eventType}`,
          `file.classification=${event.file?.classification ?? "unknown"}`,
          "usb.present=true",
          `usb.approved=${String(event.usb.approved ?? false)}`,
          `behavior.truthClass=${event.behavior?.truthClass ?? "legacy_unknown"}`,
          `behavior.operationSemantics=${event.behavior?.operationSemantics ?? "legacy_unknown"}`,
        ],
        explanation:
          "A confidential or restricted file observation was correlated with a removable-media boundary. " +
          "This does not prove source-to-destination copy causality or the responsible process; the rule uses metadata and hashes only.",
        requiredEvidence: ["file classification", "destination media identity", "device and user attribution"],
        riskContribution: event.usb.approved ? 28 : 48,
        dataCompleteness: event.userId && event.deviceId && event.file?.sha256 ? 95 : 72,
      };
    },
  },
  {
    id: "RULE-UNAPPROVED-CLOUD-UPLOAD",
    version: 1,
    title: "Sensitive file uploaded to an unapproved cloud destination",
    evaluate(event) {
      if (event.eventType !== "file_uploaded" || !sensitiveFile(event)) return null;
      const domain = event.destination?.domain?.toLowerCase();
      const explicitlyApproved = event.destination?.approved === true;
      const approved = explicitlyApproved || (domain ? approvedCloudDomains().has(domain) : false);
      if (approved) return null;
      return {
        severity: event.file?.classification === "restricted" ? "critical" : "high",
        matchedConditions: [
          `eventType=${event.eventType}`,
          `file.classification=${event.file?.classification ?? "unknown"}`,
          `destination.domain=${domain ?? "missing"}`,
          "destination.approved=false",
        ],
        explanation:
          "A sensitive file metadata event indicates upload to a destination outside the approved cloud allowlist.",
        requiredEvidence: ["file classification", "destination domain", "upload volume", "user and device attribution"],
        riskContribution: 52,
        dataCompleteness: domain && event.userId && event.deviceId && event.file?.sha256 ? 96 : 68,
      };
    },
  },
  {
    id: "RULE-AGENT-TAMPERING",
    version: 1,
    title: "Endpoint agent tampering observed",
    evaluate(event) {
      if (event.eventType !== "agent_tampering") return null;
      return {
        severity: "critical",
        matchedConditions: ["eventType=agent_tampering"],
        explanation:
          "The endpoint collector reported a tamper condition. The platform records the provider observation and requires analyst verification.",
        requiredEvidence: ["agent health event", "signed agent identity", "device attribution"],
        riskContribution: 45,
        dataCompleteness: event.deviceId ? 88 : 55,
      };
    },
  },
  {
    id: "RULE-PRIVILEGED-TOOL",
    version: 1,
    title: "Privileged tool execution requires review",
    evaluate(event) {
      if (event.eventType !== "process_start" || event.process?.privileged !== true) return null;
      if (event.metadata.authorizedMaintenance === true) return null;
      return {
        severity: "medium",
        matchedConditions: ["eventType=process_start", "process.privileged=true", "authorizedMaintenance=false"],
        explanation:
          "A privileged process started outside a declared maintenance context. This is a review signal, not proof of malicious intent.",
        requiredEvidence: ["process identity", "user role", "maintenance change reference"],
        riskContribution: 24,
        dataCompleteness: event.userId && event.deviceId && event.process?.sha256 ? 90 : 64,
      };
    },
  },
];

export function evaluateDeterministicRules(event: NormalizedTelemetryEvent): RuleMatch[] {
  if (isAgentHelperNoise(event)) return [];
  const evaluatedAt = new Date().toISOString();
  return rules.flatMap((rule) => {
    const match = rule.evaluate(event);
    if (!match) return [];
    return [
      {
        ...event,
        ...match,
        id: stableId("det", event.tenantId, event.eventId, rule.id, String(rule.version)),
        eventId: event.eventId,
        ruleId: rule.id,
        ruleVersion: rule.version,
        title: rule.title,
        evaluatedAt,
        simulated: event.truthState === "simulated",
      } satisfies RuleMatch,
    ];
  });
}

export function getRuleCatalog() {
  return rules.map(({ id, version, title }) => ({ id, version, title }));
}
