import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file) => fs.readFileSync(file, "utf8");
const contract = JSON.parse(read("contracts/behavior-provenance-matrix-v1.json"));

test("A2D4 behavior contract separates truth, history and file semantics", () => {
  assert.equal(contract.schemaVersion, "behavior-provenance-matrix-v1");
  assert.equal(contract.currentHistory.usb.current, "AUTHORITATIVE_CURRENT");
  assert.equal(contract.currentHistory.process.current, "INFERRED");
  assert.equal(contract.fileOperations.OPEN_ACCESS.p0Truth, "UNAVAILABLE");
  assert.equal(contract.fileOperations.COPY.semantics, "CORRELATED_TRANSFER");
  assert.equal(contract.privacy.rawFileContentCollected, false);
});

test("A2D4 dashboard consumes behavior context without replacing DetectionEvidenceV1", () => {
  const types = read("src/types/telemetry-event-context.ts");
  const telemetryTypes = read("src/types/insider-risk.ts");
  const schema = read("src/schemas/insider-risk.schema.ts");
  const endpoint = read("src/components/operational/endpoint-control-file-activity-sections.tsx");
  const detection = read("src/features/alerts/alert-evidence-sections.tsx");
  assert.match(types, /export type BehaviorContextV1/);
  assert.match(telemetryTypes, /\"file_modified\"/);
  assert.match(schema, /behaviorContextV1Schema/);
  assert.match(endpoint, /FILE_OPEN is unavailable/);
  assert.match(endpoint, /Internet-zone metadata is not presented as proof/);
  assert.match(detection, /model\.sourceEvent\.behavior/);
  assert.match(detection, /Detection-time snapshot/);
});

test("A2D4 incident and role queues retain ownership and verification gates", () => {
  const lifecycle = read("src/services/incident-lifecycle.service.ts");
  const readiness = read("src/features/incidents/components/incident-investigation-room.tsx");
  const support = read("src/services/support-query-operational.ts");
  const soc = read("src/features/soc/soc-queue-panel.tsx");
  const command = read("src/app/(platform)/page.tsx");
  assert.match(lifecycle, /Assign an accountable incident owner before resolution/);
  assert.match(lifecycle, /every response is verified, rolled back, or rejected/);
  assert.match(readiness, /workspace\?\.case\.state === "closed"/);
  assert.match(readiness, /workspace\.case\.closureReason !== "remediated"/);
  assert.match(readiness, /responseNotRequired = nonRemediatedClosure && responseActions\.length === 0/);
  assert.match(readiness, /No response action required/);
  assert.match(readiness, /caseClosed \? "Case completed" : "Decision pending"/);
  assert.match(readiness, /Source evidence and provider receipts remain unchanged/);
  assert.match(support, /nextAction/);
  assert.match(support, /blocker/);
  assert.match(soc, /verificationState/);
  assert.match(command, /SOC work queue|\{queueRole\} work queue/);
  assert.match(command, /support items need action/);
});

test("A2D4 incident mobile queue remains bounded without horizontal overflow", () => {
  const design = read("src/styles/design-system.css");
  assert.match(design, /@media \(max-width: 639px\)[\s\S]*\.soc-workbench-queue-list \{[\s\S]*overflow-x: hidden;/);
  assert.match(design, /@media \(max-width: 639px\)[\s\S]*\.soc-workbench-queue-row \{[\s\S]*min-width: 0;/);
  assert.match(design, /\.endpoint-control-workspace \{[\s\S]*overflow-x: clip;/);
});
