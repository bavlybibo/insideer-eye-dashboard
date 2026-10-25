import { readFileSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const apiRoot = join(root, "src/app/api");
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

function apiPath(file) {
  const display = relative(apiRoot, file)
    .replaceAll("\\", "/")
    .replace(/\/route\.ts$/, "");
  return `/${display.replace(/\[([^\]]+)\]/g, "{$1}")}`;
}

function operationId(method, path) {
  return `${method}_${path
    .replace(/^\//, "")
    .replace(/[{}]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")}`;
}

function requestSchema(method, path) {
  if (!["post", "put", "patch"].includes(method)) return undefined;
  const rules = [
    [/^\/auth\/login$/, "LoginRequest"],
    [/^\/auth\/register-request$/, "RegistrationRequestInput"],
    [/^\/admin\/access-requests\/\{requestId\}$/, "AccessRequestActionInput"],
    [/^\/telemetry\/events$/, "TelemetryEventInput"],
    [/^\/incidents\/\{incidentId\}\/response-requests$/, "ResponseActionRequest"],
    [/^\/response-actions\/\{actionId\}\/transition$/, "ResponseActionTransitionInput"],
    [/^\/response-actions\/\{actionId\}\/provider-result$/, "ProviderResultInput"],
    [/^\/response-actions\/\{actionId\}\/verify$/, "VerificationInput"],
    [/^\/decisions\/requests$/, "GovernedRequestInput"],
    [/^\/decisions\/requests\/\{requestId\}$/, "GovernedRequestUpdateInput"],
    [/^\/decisions\/\{decisionId\}\/notes$/, "AnalystNoteInput"],
    [/^\/decisions\/\{decisionId\}\/notes\/\{noteId\}$/, "AnalystNoteUpdateInput"],
    [/^\/device-actions$/, "DeviceActionRequest"],
    [/^\/incident-actions$/, "IncidentActionRequest"],
    [/^\/user-actions$/, "UserActionRequest"],
    [/^\/identity-links$/, "IdentityLinkInput"],
    [/^\/integrations$/, "IntegrationCreateInput"],
    [/^\/integrations\/\{connectorId\}$/, "IntegrationUpdateInput"],
    [/^\/integrations\/\{connectorId\}\/actions$/, "IntegrationActionInput"],
    [/^\/integrations\/\{connectorId\}\/deliveries$/, "ServiceManagementDeliveryInput"],
    [/^\/integrations\/webhook\/\{connectorId\}$/, "IntegrationInboundBatch"],
    [/^\/integrations\/export$/, "IntegrationExportInput"],
    [/^\/soc\/entity-criticality$/, "EntityCriticalityInput"],
    [/^\/soc\/incidents\/\{incidentId\}\/case\/actions$/, "IncidentCaseActionInput"],
    [/^\/soc\/detection-rules$/, "DetectionRuleCreateInput"],
    [/^\/soc\/detection-rules\/\{ruleId\}$/, "DetectionRuleUpdateInput"],
    [/^\/soc\/detection-rules\/\{ruleId\}\/actions$/, "DetectionRuleActionInput"],
    [/^\/policies$/, "CreatePolicyInput"],
    [/^\/policies\/\{policyId\}$/, "UpdatePolicyInput"],
    [/^\/agents$/, "AgentEnrollmentInput"],
    [/^\/agents\/enrollments$/, "AgentEnrollmentInput"],
    [/^\/agents\/enrollments\/\{enrollmentId\}\/actions$/, "AgentEnrollmentActionInput"],
    [/^\/agent\/v1\/support\/tickets$/, "AgentSupportTicketInput"],
    [/^\/agent\/v1\/support\/messages$/, "AgentSupportMessageInput"],
    [/^\/agent\/v1\/support\/receipts$/, "AgentSupportReceiptInput"],
    [/^\/agent\/v1\/support\/sessions\/\{sessionId\}\/action$/, "AgentRemoteSupportActionInput"],
    [/^\/support\/messages$/, "SupportOperatorMessageInput"],
    [/^\/support\/sessions$/, "SupportRemoteSessionInput"],
    [/^\/support\/sessions\/\{sessionId\}\/action$/, "SupportRemoteActionInput"],
    [/^\/admin\/(actions|environments)$/, "OrganizationActionInput"],
    [/^\/network\/investigations$/, "CreateNetworkInvestigationInput"],
    [/^\/network\/actions\//, "NetworkActionRequest"],
    [/^\/internal\/detection-efficacy$/, "DetectionEfficacyInput"],
    [/^\/remediation\/provider\/identities$/, "RemediationProviderCredentialIssueInput"],
    [/^\/remediation\/provider\/identities\/\{providerId\}\/rotate$/, "RemediationProviderCredentialRotateInput"],
    [/^\/remediation\/provider\/identities\/\{providerId\}\/revoke$/, "RemediationProviderCredentialRevokeInput"],
    [/^\/remediation\/provider\/work\/\{workId\}\/renew$/, "RemediationProviderWorkRenewalInput"],
  ];
  return rules.find(([pattern]) => pattern.test(path))?.[1] ?? "GenericMutationInput";
}

function isRemediationProviderRuntimePath(path) {
  return (
    path === "/remediation/provider/receipts" ||
    path === "/remediation/provider/work" ||
    path.startsWith("/remediation/provider/work/")
  );
}

function successContract(method, path) {
  if (path === "/internal/detection-efficacy") return { status: "200", schema: "SuccessEnvelope" };
  if (path === "/remediation/provider/receipts") return { status: "200", schema: "RemediationProviderReceiptResponse" };
  if (path === "/remediation/provider/work" && method === "get")
    return { status: "200", schema: "RemediationProviderWorkResponse" };
  if (path.startsWith("/remediation/provider/work/") && method === "post")
    return { status: "200", schema: "RemediationProviderWorkRenewalResponse" };
  return ["post", "put", "patch", "delete"].includes(method)
    ? { status: "202", schema: "AcceptedEnvelope" }
    : { status: "200", schema: "SuccessEnvelope" };
}

const routeFiles = (await walk(apiRoot)).filter((file) => file.endsWith("route.ts")).sort();
const records = [];
for (const file of routeFiles) {
  const source = await readFile(file, "utf8");
  const methods = [...source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map((match) =>
    match[1].toLowerCase(),
  );
  records.push({ path: apiPath(file), methods });
}

const out = [];
out.push("openapi: 3.1.0");
out.push("info:");
out.push("  title: Insideer Eye Control Plane API");
out.push(`  version: ${packageJson.version}`);
out.push(
  "  description: Privacy-first control-plane contracts for authenticated telemetry, explainable detection, incidents, governed response, and verification. External enforcement remains provider-owned.",
);
out.push("servers:");
out.push("  - url: /api");
out.push("security:");
out.push("  - sessionCookie: []");
out.push("paths:");
for (const record of records) {
  out.push(`  ${record.path}:`);
  const params = [...record.path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
  for (const method of record.methods) {
    const tag = record.path.split("/")[1] || "platform";
    out.push(`    ${method}:`);
    out.push(`      operationId: ${operationId(method, record.path)}`);
    out.push(`      tags: [${tag}]`);
    out.push(`      summary: ${method.toUpperCase()} ${record.path}`);
    if (record.path === "/auth/login" || record.path.startsWith("/auth/oidc/") || record.path.startsWith("/health")) {
      out.push("      security: []");
    }
    if (record.path === "/telemetry/events" && method === "post") {
      out.push("      security:");
      out.push("        - collectorBearer: []");
    }
    if (record.path.includes("/provider-result")) {
      out.push("      security:");
      out.push("        - collectorBearer: []");
    }
    if (record.path.startsWith("/integrations/webhook/")) {
      out.push("      security:");
      out.push("        - integrationBearer: []");
    }
    if (record.path.startsWith("/agent/v1")) {
      out.push("      security:");
      out.push("        - agentBearer: []");
    }
    if (record.path === "/internal/detection-efficacy") {
      out.push("      security:");
      out.push("        - detectionEfficacyBearer: []");
    } else if (record.path.startsWith("/internal/")) {
      out.push("      security:");
      out.push("        - internalBearer: []");
    }
    if (isRemediationProviderRuntimePath(record.path)) {
      out.push("      security:");
      out.push("        - remediationProviderBearer: []");
    }
    const mutation = ["post", "put", "patch", "delete"].includes(method);
    if (params.length || mutation) {
      out.push("      parameters:");
      for (const param of params) {
        out.push(`        - name: ${param}`);
        out.push("          in: path");
        out.push("          required: true");
        out.push("          schema:");
        out.push("            type: string");
      }
      if (mutation) out.push("        - $ref: '#/components/parameters/IdempotencyKey'");
    }
    const schema = requestSchema(method, record.path);
    if (schema) {
      out.push("      requestBody:");
      out.push("        required: true");
      out.push("        content:");
      out.push("          application/json:");
      out.push("            schema:");
      out.push(`              $ref: '#/components/schemas/${schema}'`);
    }
    out.push("      responses:");
    const success = successContract(method, record.path);
    out.push(`        '${success.status}':`);
    out.push("          description: Successful control-plane response");
    out.push("          content:");
    out.push("            application/json:");
    out.push("              schema:");
    out.push(`                $ref: '#/components/schemas/${success.schema}'`);
    out.push("        '4XX':");
    out.push("          description: Request, authentication or authorization error");
    out.push("          content:");
    out.push("            application/json:");
    out.push("              schema:");
    out.push("                $ref: '#/components/schemas/ErrorEnvelope'");
    out.push("        '5XX':");
    out.push("          description: Backend or external-service error");
    out.push("          content:");
    out.push("            application/json:");
    out.push("              schema:");
    out.push("                $ref: '#/components/schemas/ErrorEnvelope'");
  }
}

out.push("components:");
out.push("  securitySchemes:");
out.push("    sessionCookie:");
out.push("      type: apiKey");
out.push("      in: cookie");
out.push("      name: insideer_eye_session");
out.push("    collectorBearer:");
out.push("      type: http");
out.push("      scheme: bearer");
out.push("    agentBearer:");
out.push("      type: http");
out.push("      scheme: bearer");
out.push("      bearerFormat: Agent credential");
out.push("    internalBearer:");
out.push("      type: http");
out.push("      scheme: bearer");
out.push("      bearerFormat: GA or scheduler token");
out.push("    detectionEfficacyBearer:");
out.push("      type: http");
out.push("      scheme: bearer");
out.push("      bearerFormat: Detection efficacy harness token");
out.push("    integrationBearer:");
out.push("      type: http");
out.push("      scheme: bearer");
out.push("      bearerFormat: Integration connector token");
out.push("    remediationProviderBearer:");
out.push("      type: http");
out.push("      scheme: bearer");
out.push("      bearerFormat: Endpoint remediation provider token");
out.push("  parameters:");
out.push("    IdempotencyKey:");
out.push("      name: Idempotency-Key");
out.push("      in: header");
out.push("      required: false");
out.push("      schema:");
out.push("        type: string");
out.push("        format: uuid");
out.push("  schemas:");
out.push("    EntityScope:");
out.push("      type: object");
out.push("      required: [tenantId, organizationId, environmentId]");
out.push("      properties:");
out.push("        tenantId: { type: string }");
out.push("        organizationId: { type: string }");
out.push("        environmentId: { type: string }");
out.push("        workspaceId: { type: string }");
out.push("        siteId: { type: string }");
out.push("    ApiMeta:");
out.push("      type: object");
out.push("      required: [requestId, correlationId, timestamp, apiVersion, scope]");
out.push("      properties:");
out.push("        requestId: { type: string }");
out.push("        correlationId: { type: string }");
out.push("        timestamp: { type: string, format: date-time }");
out.push("        apiVersion: { type: string }");
out.push("        scope: { $ref: '#/components/schemas/EntityScope' }");
out.push("    SuccessEnvelope:");
out.push("      type: object");
out.push("      required: [data, meta]");
out.push("      properties:");
out.push("        data: {}");
out.push("        meta: { $ref: '#/components/schemas/ApiMeta' }");
out.push("    AcceptedEnvelope:");
out.push("      type: object");
out.push("      required: [data, meta]");
out.push("      properties:");
out.push("        data:");
out.push("          type: object");
out.push("          required: [accepted, operationId, message]");
out.push("          properties:");
out.push("            accepted: { type: boolean }");
out.push("            operationId: { type: string }");
out.push("            message: { type: string }");
out.push("            auditReference: { type: string }");
out.push("            resource: {}");
out.push("        meta: { $ref: '#/components/schemas/ApiMeta' }");
out.push("    ErrorEnvelope:");
out.push("      type: object");
out.push("      required: [error, meta]");
out.push("      properties:");
out.push("        error:");
out.push("          type: object");
out.push("          required: [code, message]");
out.push("          properties:");
out.push("            code:");
out.push("              type: string");
out.push(
  "              enum: [AUTH_REQUIRED, ACCESS_DENIED, VALIDATION_FAILED, RESOURCE_NOT_FOUND, VERSION_CONFLICT, IDEMPOTENCY_CONFLICT, PERMISSION_DENIED, PROVIDER_UNAVAILABLE, REQUEST_ALREADY_EXISTS, PAYLOAD_TOO_LARGE, RATE_LIMITED, ACTION_REQUIRES_APPROVAL, EXTERNAL_SERVICE_UNAVAILABLE, AGENT_OFFLINE, POLICY_CONFLICT, STATE_CONFLICT, REQUEST_TIMEOUT, UNKNOWN_ERROR]",
);
out.push("            message: { type: string }");
out.push("            details: {}");
out.push("        meta: { $ref: '#/components/schemas/ApiMeta' }");

const objectSchemas = [
  "GenericMutationInput",
  "GovernedRequestInput",
  "GovernedRequestUpdateInput",
  "AnalystNoteInput",
  "AnalystNoteUpdateInput",
  "LoginRequest",
  "RegistrationRequestInput",
  "AccessRequestActionInput",
  "DeviceActionRequest",
  "CreatePolicyInput",
  "UpdatePolicyInput",
  "AgentEnrollmentInput",
  "AgentEnrollmentActionInput",
  "OrganizationActionInput",
  "IncidentActionRequest",
  "UserActionRequest",
  "IdentityLinkInput",
  "NetworkActionRequest",
  "CreateNetworkInvestigationInput",
  "TelemetryEventInput",
  "ResponseActionRequest",
  "ResponseActionTransitionInput",
  "ProviderResultInput",
  "VerificationInput",
  "AgentSupportTicketInput",
  "AgentSupportMessageInput",
  "AgentSupportReceiptInput",
  "AgentRemoteSupportActionInput",
  "SupportOperatorMessageInput",
  "SupportRemoteSessionInput",
  "SupportRemoteActionInput",
  "NetworkSummary",
  "NetworkConnection",
  "NetworkSensor",
  "NetworkInvestigation",
  "EntityCriticalityInput",
  "DetectionRuleCreateInput",
  "DetectionRuleUpdateInput",
  "DetectionRuleActionInput",
  "IncidentCaseActionInput",
  "IntegrationCreateInput",
  "IntegrationUpdateInput",
  "IntegrationActionInput",
  "ServiceManagementDeliveryInput",
  "IntegrationInboundBatch",
  "IntegrationExportInput",
  "DetectionEfficacyInput",
  "RemediationProviderCredentialIssueInput",
  "RemediationProviderCredentialRotateInput",
  "RemediationProviderCredentialRevokeInput",
  "RemediationProviderWorkRenewalInput",
  "RemediationProviderReceiptResponse",
  "RemediationProviderWorkResponse",
  "RemediationProviderWorkRenewalResponse",
];
for (const name of objectSchemas) {
  out.push(`    ${name}:`);
  out.push("      type: object");
  out.push("      additionalProperties: true");
}

await writeFile(join(root, "openapi/insideer-eye-api.yaml"), `${out.join("\n")}\n`);
console.log(`Generated OpenAPI for ${records.length} paths.`);
