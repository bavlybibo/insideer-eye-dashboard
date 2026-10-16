import assert from "node:assert/strict";
import test from "node:test";

import {
  applySupportSlaTransition,
  defaultSupportTeam,
  initialSupportSla,
  reopenSupportForEmployeeReply,
  supportSlaSnapshot,
} from "../../src/services/support-ticket-lifecycle.ts";

function ticket(overrides = {}) {
  return {
    tenantId: "tenant_a", organizationId: "org_a", environmentId: "env_prod",
    id: "sup_1", agentId: "agt_1", deviceId: "dev_1", category: "device", title: "Device issue",
    state: "in_progress", priority: "normal", owner: "IT Service Desk", assignedTeam: "it_service_desk",
    firstResponseDueAt: "2026-08-28T04:00:00.000Z", resolutionDueAt: "2026-08-30T00:00:00.000Z",
    slaPausedSeconds: 0, reopenCount: 0, createdAt: "2026-08-28T00:00:00.000Z", updatedAt: "2026-08-28T00:00:00.000Z",
    unreadMessages: 0, requiresEmployeeAction: false,
    ...overrides,
  };
}

test("support SLA targets are deterministic by priority", () => {
  assert.equal(defaultSupportTeam("security"), "security_operations");
  assert.equal(defaultSupportTeam("endpoint"), "endpoint_operations");
  const urgent = initialSupportSla("urgent", "2026-08-28T00:00:00.000Z");
  assert.equal(urgent.firstResponseDueAt, "2026-08-28T00:15:00.000Z");
  assert.equal(urgent.resolutionDueAt, "2026-08-28T04:00:00.000Z");
});

test("waiting on employee pauses and resume extends SLA deadlines", () => {
  const paused = applySupportSlaTransition(ticket(), "waiting_on_employee", "2026-08-28T01:00:00.000Z");
  assert.equal(paused.slaPausedAt, "2026-08-28T01:00:00.000Z");
  const resumed = applySupportSlaTransition(paused, "waiting_on_it", "2026-08-28T02:00:00.000Z");
  assert.equal(resumed.slaPausedAt, undefined);
  assert.equal(resumed.slaPausedSeconds, 3600);
  assert.equal(resumed.firstResponseDueAt, "2026-08-28T05:00:00.000Z");
  assert.equal(resumed.resolutionDueAt, "2026-08-30T01:00:00.000Z");
});

test("employee reply reopens a resolved ticket and clears resolution state", () => {
  const reopened = reopenSupportForEmployeeReply(ticket({
    state: "resolved", resolvedAt: "2026-08-28T03:00:00.000Z", resolutionCode: "software_fix",
    resolutionSummary: "Fixed", slaPausedAt: "2026-08-28T03:00:00.000Z", reopenCount: 2,
  }), "2026-08-28T04:00:00.000Z");
  assert.equal(reopened.state, "waiting_on_it");
  assert.equal(reopened.reopenCount, 3);
  assert.equal(reopened.resolvedAt, undefined);
  assert.equal(reopened.resolutionCode, undefined);
  assert.equal(reopened.reopenedAt, "2026-08-28T04:00:00.000Z");
});

test("SLA snapshot distinguishes risk, breach and paused states", () => {
  assert.equal(supportSlaSnapshot(ticket(), "2026-08-28T03:30:00.000Z").firstResponse, "at_risk");
  assert.equal(supportSlaSnapshot(ticket(), "2026-08-28T05:00:00.000Z").firstResponse, "breached");
  assert.equal(supportSlaSnapshot(ticket({ state: "waiting_on_employee", slaPausedAt: "2026-08-28T01:00:00.000Z" }), "2026-08-28T05:00:00.000Z").resolution, "paused");
});
