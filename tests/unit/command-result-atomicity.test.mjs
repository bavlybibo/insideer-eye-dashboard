import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import load from "../helpers/load-typescript.cjs";
const source = (file) => fileURLToPath(new URL("../../src/" + file, import.meta.url));
const identity = {
  tenantId: "synthetic-t",
  organizationId: "synthetic-o",
  environmentId: "synthetic-e",
  agentId: "synthetic-a",
  deviceId: "synthetic-d",
};
function fixture(options = {}) {
  const started = new Date(Date.now() - 5000).toISOString(),
    finished = new Date(Date.now() - 1000).toISOString();
  const initial = {
    ...identity,
    id: "synthetic-c",
    commandType: "refresh_policy",
    state: "running",
    version: 4,
    parameters: {},
    createdAt: started,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    updatedAt: started,
    ...options.initial,
  };
  const result = {
    schemaVersion: "1.0",
    state: "completed",
    startedAt: started,
    finishedAt: finished,
    summary: "Synthetic receipt",
    details: { policyReachable: true },
    evidence: { integrityHash: "0".repeat(64), observedAt: finished },
    receipt: {
      schemaVersion: "1.0",
      commandId: initial.id,
      commandType: "refresh_policy",
      agentReceivedAt: started,
      executionStartedAt: started,
      verificationObservedAt: finished,
      verificationState: "provider_confirmed",
      targetVerified: false,
      rollbackAvailable: false,
    },
    version: 4,
  };
  let state = { command: structuredClone(initial), events: [], audits: [] },
    number = 0,
    syncs = 0,
    capturedPlan;
  const statements = [],
    rollbacks = [];
  const pool = () => {
    throw Error("SQL_OUTSIDE_TRANSACTION");
  };
  pool.begin = async (work) => {
    const id = ++number,
      snapshot = structuredClone(state),
      settings = {};
    const tx = async (strings, ...values) => {
      const text = strings.join("?");
      statements.push({ id, text });
      if (text.includes("set_config")) {
        const key = text.match(/'app\.([^']+)'/)[1];
        settings[key] = values[0];
        return [];
      }
      if (text.includes("select record from agent_commands")) {
        return values.includes(state.command.id) &&
          values.includes(state.command.tenantId) &&
          values.includes(state.command.organizationId) &&
          values.includes(state.command.environmentId)
          ? [{ record: structuredClone(state.command) }]
          : [];
      }
      assert.equal(settings.tenant_id, identity.tenantId);
      assert.equal(settings.organization_id, identity.organizationId);
      assert.equal(settings.environment_id, identity.environmentId);
      assert.equal(settings.agent_id, identity.agentId);
      if (text.includes("update agent_commands")) {
        const next = values.find(
          (v) => v && typeof v === "object" && v.id === initial.id && Number.isInteger(v.version),
        );
        if (options.concurrentConflict || state.command.version !== values.at(-1)) return [];
        state.command = structuredClone(next);
        if (options.failAt === next.state) throw Error("SYNTHETIC_INTERRUPTION_" + next.state);
        return [{ record: structuredClone(state.command) }];
      }
      if (text.includes("insert into agent_command_events")) {
        state.events.push(structuredClone(values.find((v) => v?.newState)));
        if (options.failAt === "timeline") throw Error("SYNTHETIC_INTERRUPTION_timeline");
        return [];
      }
      if (text.includes("insert into security_audit_events")) {
        state.audits.push(structuredClone(values.find((v) => v?.outcome)));
        if (options.failAt === "audit") throw Error("SYNTHETIC_INTERRUPTION_audit");
        return [];
      }
      throw Error("UNEXPECTED_SYNTHETIC_SQL");
    };
    tx.json = (v) => v;
    try {
      return await work(tx);
    } catch (error) {
      state = snapshot;
      rollbacks.push(id);
      throw error;
    }
  };
  const mocks = {
    "@/repositories/insider-risk.repository.factory": {
      getInsiderRiskRepository: () => ({ createAuditEvent: async () => {} }),
    },
    "@/services/file-policy-receipt.service": {
      syncFilePolicyCommandReceipt: async () => {
        syncs++;
        if (options.failSync && syncs === 1) throw Error("SYNTHETIC_SYNC_UNAVAILABLE");
      },
    },
  };
  const { PostgresAgentControlPlaneRepository } = load(
    source("repositories/postgres-agent-control-plane.repository.ts"),
    mocks,
  );
  const repository = new PostgresAgentControlPlaneRepository(pool);
  const commit = repository.commitCommandResult.bind(repository);
  repository.commitCommandResult = async (input) => {
    capturedPlan = structuredClone(input);
    return commit(input);
  };
  const service = load(source("services/agent-control-plane/command.service.ts"), {
    ...mocks,
    "@/repositories/agent-control-plane.repository.factory": { getAgentControlPlaneRepository: () => repository },
  });
  return {
    result,
    initial,
    repository,
    statements,
    rollbacks,
    get plan() {
      return capturedPlan;
    },
    get state() {
      return state;
    },
    get syncs() {
      return syncs;
    },
    complete: (payload = result, who = identity) =>
      service.completeAgentCommand(who, initial.id, payload, "synthetic-correlation"),
  };
}
test("real result service commits terminal state, both timeline events and audit in one scoped transaction", async () => {
  const f = fixture();
  const result = await f.complete();
  assert.equal(result.state, "completed");
  assert.equal(result.version, 6);
  assert.deepEqual(
    f.state.events.map((e) => e.newState),
    ["verifying", "completed"],
  );
  assert.equal(f.state.audits.length, 1);
  const writes = f.statements.filter((s) => /update agent_commands|insert into/.test(s.text));
  assert.equal(new Set(writes.map((s) => s.id)).size, 1);
});
for (const failAt of ["verifying", "completed", "timeline", "audit"])
  test("rollback entire result on interruption at " + failAt, async () => {
    const f = fixture({ failAt });
    await assert.rejects(() => f.complete(), /SYNTHETIC_INTERRUPTION/);
    assert.equal(f.state.command.state, "running");
    assert.equal(f.state.command.version, 4);
    assert.equal(f.state.events.length, 0);
    assert.equal(f.state.audits.length, 0);
    assert.equal(f.rollbacks.length, 1);
  });
test("acknowledged result infers running in the same transaction", async () => {
  const f = fixture({ initial: { state: "acknowledged" } });
  assert.equal((await f.complete()).version, 7);
  assert.deepEqual(
    f.state.events.map((e) => e.newState),
    ["running", "verifying", "completed"],
  );
});
test("lost response retry returns committed result without duplicate transitions or audit", async () => {
  const f = fixture();
  await f.complete();
  await f.complete();
  assert.equal(f.state.events.length, 2);
  assert.equal(f.state.audits.length, 1);
  assert.equal(f.syncs, 2);
});
test("post-commit projection failure is repairable by the same result retry", async () => {
  const f = fixture({ failSync: true });
  await assert.rejects(() => f.complete(), /SYNTHETIC_SYNC_UNAVAILABLE/);
  assert.equal(f.state.command.state, "completed");
  await f.complete();
  assert.equal(f.syncs, 2);
  assert.equal(f.state.audits.length, 1);
});
test("concurrent version conflict rolls back without mutation", async () => {
  const f = fixture({ concurrentConflict: true });
  await assert.rejects(
    () => f.complete(),
    (e) => e.code === "VERSION_CONFLICT",
  );
  assert.equal(f.state.command.state, "running");
  assert.equal(f.state.events.length, 0);
});
test("wrong receipt remains denied even when its evidence hash matches a completed result", async () => {
  const f = fixture();
  await f.complete();
  await assert.rejects(
    () => f.complete({ ...f.result, receipt: { ...f.result.receipt, commandId: "other" } }),
    (e) => e.status === 422,
  );
  assert.equal(f.state.audits.length, 1);
});
test("wrong Agent and foreign scope cannot commit a result", async () => {
  for (const patch of [
    { agentId: "other" },
    { tenantId: "other" },
    { organizationId: "other" },
    { environmentId: "other" },
  ]) {
    const f = fixture();
    await assert.rejects(
      () => f.complete(f.result, { ...identity, ...patch }),
      (e) => e.status === 404,
    );
    assert.equal(f.state.events.length, 0);
  }
});
test("unrelated version mismatch remains denied", async () => {
  const f = fixture();
  await assert.rejects(
    () => f.complete({ ...f.result, version: 3 }),
    (e) => e.code === "COMMAND_VERSION_CONFLICT",
  );
  assert.equal(f.state.command.version, 4);
});
test("failure result and failure audit commit together", async () => {
  const f = fixture();
  const result = await f.complete({ ...f.result, state: "failed", details: { errorCategory: "execution_failed" } });
  assert.equal(result.state, "failed");
  assert.equal(f.state.audits[0].outcome, "failure");
});

for (const [name, mutate] of [
  [
    "cross-tenant next record",
    (p) => {
      p.transitions[0].next.tenantId = "other";
    },
  ],
  [
    "cross-organization next record",
    (p) => {
      p.transitions[0].next.organizationId = "other";
    },
  ],
  [
    "cross-environment next record",
    (p) => {
      p.transitions[0].next.environmentId = "other";
    },
  ],
  [
    "foreign event scope",
    (p) => {
      p.transitions[0].event.tenantId = "other";
    },
  ],
  [
    "foreign audit scope",
    (p) => {
      p.audit.tenantId = "other";
    },
  ],
  [
    "wrong audit actor",
    (p) => {
      p.audit.actorId = "other";
    },
  ],
  [
    "wrong audit target",
    (p) => {
      p.audit.targetId = "other";
    },
  ],
  [
    "wrong event state",
    (p) => {
      p.transitions[0].event.newState = "completed";
    },
  ],
  [
    "skipped version",
    (p) => {
      p.transitions[0].next.version += 1;
    },
  ],
  [
    "stale expected version",
    (p) => {
      p.transitions[0].expectedVersion -= 1;
    },
  ],
  [
    "missing terminal transition",
    (p) => {
      p.transitions.pop();
    },
  ],
  [
    "extra terminal transition",
    (p) => {
      p.transitions.push(structuredClone(p.transitions.at(-1)));
    },
  ],
])
  test("atomic repository rejects " + name + " before any write", async () => {
    const sourceFixture = fixture();
    await sourceFixture.complete();
    const invalid = structuredClone(sourceFixture.plan);
    mutate(invalid);
    const target = fixture();
    await assert.rejects(() => target.repository.commitCommandResult(invalid));
    assert.equal(target.state.command.state, "running");
    assert.equal(target.state.command.version, 4);
    assert.equal(target.state.events.length, 0);
    assert.equal(target.state.audits.length, 0);
    assert.equal(
      target.statements.some((s) => /update agent_commands|insert into/.test(s.text)),
      false,
    );
  });
