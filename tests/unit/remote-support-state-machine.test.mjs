import assert from "node:assert/strict";
import test from "node:test";

import { applyEmployeeRemoteTransition, applyOperatorRemoteTransition } from "../../src/services/remote-support-state-machine.ts";

function session(overrides = {}) {
  return {
    tenantId: "tenant_a", organizationId: "org_a", environmentId: "env_prod",
    id: "rss_1", ticketId: "sup_1", agentId: "agt_1", deviceId: "dev_1",
    state: "active", accessLevel: "view_only",
    technician: { technicianId: "usr_1", displayName: "Technician", role: "it_admin", organization: "Org", identityVerified: true, avatarInitials: "TE" },
    reason: "Support", createdAt: "2026-08-28T00:00:00.000Z", consentedAt: "2026-08-28T00:00:10.000Z", startedAt: "2026-08-28T00:00:10.000Z",
    employeeCanPause: true, employeeCanEnd: true, visibleSessionBanner: true, clipboardSharingEnabled: false, fileTransferEnabled: false,
    provider: "insideer_eye_agent", providerState: "view_active", providerCapabilities: ["screen_view", "mouse_keyboard_control", "jit_elevation_broker", "typed_it_actions"],
    auditEntries: [],
    ...overrides,
  };
}

test("control request is capability-gated and retry-idempotent", () => {
  const now = new Date("2026-08-28T00:01:00.000Z");
  const first = applyOperatorRemoteTransition(session(), "request_control", "Need input", now);
  assert.equal(first.session.pendingRequest?.kind, "upgrade_control");
  assert.equal(first.idempotent, false);
  const retry = applyOperatorRemoteTransition(first.session, "request_control", "Need input", new Date("2026-08-28T00:01:10.000Z"));
  assert.equal(retry.idempotent, true);
  assert.throws(() => applyOperatorRemoteTransition(session({ providerCapabilities: ["screen_view"] }), "request_control", "Need input", now), /has not reported mouse\/keyboard control/);
});

test("employee control consent preserves paused state", () => {
  const now = new Date("2026-08-28T00:02:00.000Z");
  const requested = applyOperatorRemoteTransition(session({ state: "paused", pausedAt: "2026-08-28T00:01:00.000Z" }), "request_control", "Need input", new Date("2026-08-28T00:01:30.000Z"));
  const allowed = applyEmployeeRemoteTransition(requested.session, "allow_control", now);
  assert.equal(allowed.session.state, "paused");
  assert.equal(allowed.session.accessLevel, "control");
  assert.equal(allowed.session.pendingRequest, undefined);
});

test("terminal end transition is idempotent", () => {
  const now = new Date("2026-08-28T00:02:00.000Z");
  const ended = applyOperatorRemoteTransition(session(), "end", "Done", now);
  assert.equal(ended.session.state, "ended");
  assert.equal(ended.idempotent, false);
  const retry = applyOperatorRemoteTransition(ended.session, "end", "Done", new Date("2026-08-28T00:03:00.000Z"));
  assert.equal(retry.idempotent, true);
});

test("JIT elevation requires capability and expires back to control on next transition", () => {
  const control = session({ accessLevel: "control", providerState: "control_active" });
  const requested = applyOperatorRemoteTransition(control, "request_elevation", "Admin action", new Date("2026-08-28T00:01:00.000Z"));
  const elevated = applyEmployeeRemoteTransition(requested.session, "allow_elevation", new Date("2026-08-28T00:01:10.000Z"));
  assert.equal(elevated.session.accessLevel, "elevated");
  const ended = applyOperatorRemoteTransition(elevated.session, "end", "Done", new Date("2026-08-28T00:12:00.000Z"));
  assert.equal(ended.session.state, "ended");
  assert.equal(ended.session.accessLevel, "control");
  assert.equal(ended.session.elevationExpiresAt, undefined);
});
