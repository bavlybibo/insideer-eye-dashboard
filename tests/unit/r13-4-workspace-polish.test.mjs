import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("R13.4 Overview prioritizes active work before the globe", () => {
  const source = read("src/app/(platform)/page.tsx");
  assert.ok(source.includes("What needs attention now"));
  assert.ok(source.indexOf("WorkspacePriorityStrip") < source.indexOf("Network geography"));
  assert.ok(source.includes("Decorative land reference only"));
});

test("R13.4 Support separates operator priorities from queue filters", () => {
  const source = read("src/features/support/support-workspace-overview.tsx");
  assert.ok(source.includes("Support Operations"));
  assert.ok(source.includes("WorkspacePriorityStrip"));
  assert.ok(source.includes('aria-label="Support queue views"'));
});

test("R13.4 removes release-engineering language from polished workspaces", () => {
  const combined = [
    "src/app/(platform)/enterprise-platform/page.tsx",
    "src/features/soc/platform-health-workspace.tsx",
    "src/components/operational/endpoint-control-workspace.tsx",
  ].map(read).join("\n");
  assert.ok(!combined.includes("Enterprise Security Closure"));
  assert.ok(!combined.includes("Retained GA harness receipts"));
  assert.ok(!combined.includes("P2 scale harness"));
  assert.ok(!combined.includes("Native Agent 0.20.0-beta.3 adds"));
});

test("R13.4 Incident priorities appear before queue filters", () => {
  const source = read("src/features/incidents/components/incident-center-workspace.tsx");
  assert.ok(source.indexOf("WorkspacePriorityStrip") < source.indexOf("IncidentQueueTabs"));
  assert.ok(source.includes("Critical incidents"));
  assert.ok(source.includes("SLA at risk"));
});
