import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { supportMessageForAgent, supportTicketForAgent } from "../../src/services/agent-support-contract.service.ts";

test("employee Agent ticket projection excludes IAM and escalation-private fields", () => {
  const projected = supportTicketForAgent({
    tenantId: "tenant_secret", organizationId: "org_secret", environmentId: "env_secret",
    id: "sup_1", agentId: "agt_secret", deviceId: "dev_secret", endpointUserKey: "user-key", iamUserId: "iam_employee",
    category: "device", title: "Printer", state: "in_progress", priority: "normal", owner: "IT Service Desk",
    assignedTeam: "it_service_desk", assigneeIamUserId: "iam_technician", assigneeName: "Alex",
    firstResponseDueAt: "2026-08-28T04:00:00.000Z", resolutionDueAt: "2026-08-30T00:00:00.000Z", slaPausedSeconds: 0,
    resolutionSummary: undefined, reopenCount: 0, escalatedAt: "2026-08-28T01:00:00.000Z", escalationReason: "private SOC context",
    createdAt: "2026-08-28T00:00:00.000Z", updatedAt: "2026-08-28T00:30:00.000Z", unreadMessages: 0, requiresEmployeeAction: false,
  });
  assert.equal(projected.contractVersion, "employee-support-r7-v2");
  for (const forbidden of ["tenantId", "organizationId", "environmentId", "agentId", "deviceId", "iamUserId", "assigneeIamUserId", "escalationReason", "endpointUserKey"]) {
    assert.equal(Object.hasOwn(projected, forbidden), false, `${forbidden} must not be employee-facing`);
  }
  assert.equal(projected.assigneeName, "Alex");
  assert.equal(projected.state, "in_progress");
});

test("employee Agent message projection excludes tenancy and Agent identifiers", () => {
  const projected = supportMessageForAgent({
    tenantId: "tenant_secret", organizationId: "org_secret", environmentId: "env_secret",
    id: "msg_1", ticketId: "sup_1", agentId: "agt_secret", senderRole: "it_support", senderDisplayName: "Alex",
    body: "Please retry.", kind: "chat", deliveryState: "sent", createdAt: "2026-08-28T00:00:00.000Z",
    requiresAcknowledgement: false, quickReplies: [],
  });
  for (const forbidden of ["tenantId", "organizationId", "environmentId", "agentId"]) {
    assert.equal(Object.hasOwn(projected, forbidden), false, `${forbidden} must not be employee-facing`);
  }
  assert.equal(projected.body, "Please retry.");
});

test("support intake keeps legacy v1 and validates the Agent v1.1 contract", () => {
  const source = readFileSync(new URL("../../src/schemas/support.schema.ts", import.meta.url), "utf8");
  assert.match(source, /supportTicketCreateV1Schema/u);
  assert.match(source, /schemaVersion: z\.literal\("1\.1"\)/u);
  assert.match(source, /includeDiagnostics !== Boolean\(value\.diagnosticSummary\)/u);
  assert.match(source, /work_seriously_affected/u);
});
