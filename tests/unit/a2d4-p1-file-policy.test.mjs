import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file) => fs.readFileSync(file, "utf8");
const contract = JSON.parse(read("contracts/file-policy-v1.json"));

test("File Policy V1 preserves A2D4 P0 truth boundaries", () => {
  assert.equal(contract.truthBoundary.fileOpen, "UNSUPPORTED_P0_PROVIDER");
  assert.equal(contract.truthBoundary.fileCopy, "CORRELATED_TRANSFER");
  assert.equal(contract.truthBoundary.browserDownloadCausality, "UNAVAILABLE");
  assert.equal(contract.truthBoundary.fileEventProcessAttribution, "NOT_RESOLVED");
  assert.equal(contract.conditions.download_url, "UNSUPPORTED");
  assert.equal(contract.conditions.exact_copy, "UNSUPPORTED");
});

test("File Policy V1 exposes bounded governed actions only", () => {
  assert.equal(contract.actions.block_hash, "CONDITION_AND_AGENT_POLICY_GATED");
  assert.equal(contract.actions.quarantine, "UNAVAILABLE_FOR_AUTOMATIC_POLICY_WITHOUT_AUTHORIZED_RAW_PATH");
  assert.equal(contract.safety.arbitraryShell, false);
  assert.equal(contract.safety.genericScriptExecution, false);
  assert.equal(contract.safety.highImpactApprovalPreserved, true);
});

test("File Policy V1 uses scoped storage, optimistic revisions and typed commands", () => {
  const migration = read("database/migrations/047_a2d4_p1_file_policy_v1.sql");
  const repository = read("src/repositories/file-policy.repository.ts");
  const service = read("src/services/file-policy.service.ts");
  const command = read("src/services/agent-control-plane/command-create.service.ts");
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.match(migration, /unique \(tenant_id, organization_id, environment_id, policy_id, policy_revision, event_id\)/);
  assert.match(repository, /expectedRevision !== current\.revision/);
  assert.match(service, /updateFilePolicyRevision/);
  assert.match(service, /file-policy:\$\{policy\.id\}:\$\{policy\.revision\}:\$\{event\.eventId\}/);
  assert.match(service, /"block_file_hash" : "set_removable_read_only"/);
  assert.doesNotMatch(command, /shell|script_payload|command_line/);
});

test("File Policy V1 operator workspace explains readiness, verification and rollback", () => {
  const workspace = read("src/features/policies/file-policy-workspace.tsx");
  const evaluator = read("src/lib/file-policy-evaluator.ts");
  assert.match(workspace, /Readiness & impact/);
  assert.match(workspace, /Historical matches do not claim a block would definitely have occurred/);
  assert.match(workspace, /Verification/);
  assert.match(workspace, /Rollback/);
  assert.match(evaluator, /Automatic quarantine is unavailable/);
  assert.match(evaluator, /File-event process attribution is not resolved/);
});

