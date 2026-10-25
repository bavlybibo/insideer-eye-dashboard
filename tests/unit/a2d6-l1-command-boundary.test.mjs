import assert from "node:assert/strict";
import test from "node:test";
import { sourceLoader } from "../load-source-module.mjs";

const scope = { tenantId: "tenant_l1_test", organizationId: "org_l1_test", environmentId: "env_l1_test" };
const identity = { ...scope, agentId: "agent_l1_fixture", deviceId: "device_l1_fixture" };
const commandTypes = ["collect_snapshot", "terminate_process", "quarantine_file", "restart_agent", "run_connection_test"];

function fixture(os, capabilities = ["safe_commands", "typed_containment_commands", "file_quarantine", "response_center", "process_tree_response", "realtime_command_wait_v1"]) {
  const effects = { creates: 0, deliveries: 0, transitions: 0, signs: 0, audits: 0 };
  const agent = { ...scope, id: identity.agentId, deviceId: identity.deviceId, os, capabilities };
  let command = {
    ...scope, id: "command_l1_fixture", agentId: agent.id, commandType: "collect_snapshot", state: "queued",
    createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString(), version: 1,
  };
  const repository = {
    async getAgent(received, id) { assert.deepEqual(received, received.agentId ? identity : scope); assert.equal(id, agent.id); return agent; },
    async getPolicy() { return { dashboardControls: Object.fromEntries([
      ...commandTypes.map((name) => [`allow${name.split("_").map((part) => part[0].toUpperCase() + part.slice(1)).join("")}`, true]),
      ["maximumCommandTtlSeconds", 1800], ["humanApprovalRequiredForContainment", true],
    ]) }; },
    async createCommand(value) { effects.creates++; command = value; return { command: value }; },
    async listDeliverableCommands() { effects.deliveries++; return [command]; },
    async transitionCommand({ next }) { effects.transitions++; command = next; return next; },
    async getCommand() { return command; },
  };
  const facade = {};
  const load = sourceLoader({
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repository },
    "@/repositories/insider-risk.repository.factory": { getInsiderRiskRepository: () => { throw new Error("Telemetry access is not needed for a Linux refusal"); } },
    "@/services/agent-control-plane/audit": { auditAgentControlPlaneEvent: async () => { effects.audits++; } },
    "@/services/file-policy-receipt.service": { syncFilePolicyCommandReceipt: async () => {} },
    "@/services/agent-control-plane/command-detail.service": { getAgentCommand: async () => {} },
    "@/lib/agents/command-trust": { signAgentCommand: (value) => { effects.signs++; return value; } },
    "@/services/agent-control-plane.service": facade,
    "@/lib/api/auth": { authorizeApi: async () => ({ ok: true, scope, user: { id: "operator_l1_test", role: "super_admin" } }) },
    "@/lib/agents/auth": { authenticateAgent: async () => ({ ok: true, identity }) },
    "@/lib/agents/rate-guard": { checkAgentRateLimit: () => ({ ok: true }) },
  });
  Object.assign(facade,
    load("src/services/agent-control-plane/errors.ts"),
    load("src/services/agent-control-plane/command-create.service.ts"),
    load("src/services/agent-control-plane/command.service.ts"));
  return { load, effects, facade, agent, seedState: (state) => { command.state = state; } };
}

test("direct Linux command POSTs are denied before queue writes, even with hostile command capabilities", async () => {
  for (const capabilities of [[], ["health"], undefined]) {
    const f = fixture("linux", capabilities);
    const route = f.load("src/app/api/agents/[agentId]/commands/route.ts");
    for (const commandType of commandTypes) {
      const parameters = commandType === "terminate_process" ? { pid: 4321, startedAtEpochSeconds: 1800000000 }
        : commandType === "quarantine_file" ? { path: "/safe/fixture.txt" } : {};
      const response = await route.POST(new Request("http://test.invalid/api/agents/agent_l1_fixture/commands", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ commandType, parameters, reason: "Deterministic Linux command refusal", idempotencyKey: `l1_${commandType}` }),
      }), { params: Promise.resolve({ agentId: identity.agentId }) });
      assert.equal(response.status, 409, `${commandType}: ${await response.clone().text()}`);
      assert.equal((await response.json()).error.code, "ACCESS_DENIED");
    }
    assert.deepEqual(f.effects, { creates: 0, deliveries: 0, transitions: 0, signs: 0, audits: 0 });
  }
});

test("direct Linux command delivery GET is denied before any delivery lease or signature", async () => {
  const f = fixture("linux");
  const route = f.load("src/app/api/agent/v1/commands/route.ts");
  const response = await route.GET(new Request("http://test.invalid/api/agent/v1/commands?limit=10"));
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, "ACCESS_DENIED");
  assert.deepEqual(f.effects, { creates: 0, deliveries: 0, transitions: 0, signs: 0, audits: 0 });
});

test("Linux approval, acknowledgement and completion cannot manufacture executable state", async () => {
  const f = fixture("linux");
  const denied = (error) => error.code === "ACCESS_DENIED" && error.status === 409;
  await assert.rejects(f.facade.approveAgentCommand({ scope, commandId: "command_l1_fixture", actorId: "operator_l1_test", correlationId: "l1" }), denied);
  f.seedState("delivered");
  await assert.rejects(f.facade.acknowledgeAgentCommand(identity, "command_l1_fixture", { version: 1, state: "running", observedAt: new Date().toISOString() }), denied);
  await assert.rejects(f.facade.completeAgentCommand(identity, "command_l1_fixture", { version: 1 }, "l1"), denied);
  assert.deepEqual(f.effects, { creates: 0, deliveries: 0, transitions: 0, signs: 0, audits: 0 });
});

test("Windows creation and queued-to-delivered semantics remain available", async () => {
  const f = fixture("windows");
  const created = await f.facade.createAgentCommand({ scope, agentId: identity.agentId, actor: { id: "operator_l1_test", role: "super_admin" },
    command: { commandType: "collect_snapshot", parameters: {}, reason: "Windows unchanged control", idempotencyKey: "l1_windows" }, correlationId: "l1" });
  assert.equal(created.state, "queued");
  const delivered = await f.facade.listCommandsForAgent(identity, {});
  assert.equal(delivered.commands[0].state, "delivered");
  assert.equal(f.effects.creates, 1);
  assert.equal(f.effects.deliveries, 1);
  assert.equal(f.effects.transitions, 1);
  assert.equal(f.effects.signs, 1);
});

test("unknown/missing enrolled platform cannot authorize command transport", async () => {
  for (const os of [undefined, "macos", "unknown"]) {
    const f = fixture(os);
    await assert.rejects(f.facade.listCommandsForAgent(identity, {}), (error) => error.code === "ACCESS_DENIED");
    assert.equal(f.effects.deliveries, 0);
  }
});
