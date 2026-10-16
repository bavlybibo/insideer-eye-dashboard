import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file) => fs.readFileSync(file, "utf8");

test("R13.5 canonical state semantics remain distinct", () => {
  const copy = read("src/config/data-availability.ts");
  assert.match(copy, /label: "0 observed"/);
  assert.match(copy, /label: "Not collected"/);
  assert.match(copy, /label: "Unavailable"/);
  assert.match(copy, /label: "Permission denied"/);
  assert.match(copy, /label: "Error"/);
  assert.match(copy, /label: "Loading"/);
  assert.match(copy, /requested coverage is complete/);
  assert.match(copy, /No matching results/);
  assert.match(copy, /Source state unknown/);
  assert.match(copy, /No authoritative collection source/);
});

test("R13.5 route errors and loading use DataState-backed system", () => {
  const routeError = read("src/components/shared/workspace-route-error.tsx");
  const loading = read("src/components/shared/product-workspace-skeleton.tsx");
  assert.match(routeError, /<DataState/);
  assert.match(routeError, /state="error"/);
  assert.match(loading, /<DataState/);
  assert.match(loading, /state="loading"/);
});

test("R13.5 table and globe states use canonical renderer", () => {
  const table = read("src/components/ui/data-table.tsx");
  const globe = read("src/components/ui/wireframe-dotted-globe.tsx");
  assert.match(table, /<DataState compact state="unknown"/);
  assert.doesNotMatch(table, /emptyState \?\? <DataState compact state="observed-zero"/);
  assert.match(globe, /state="loading"/);
  assert.match(globe, /state="provider-unavailable"/);
});

test("R13.5 product-facing release jargon is removed", () => {
  const settings = read("src/features/settings/components/focused-settings-panel.tsx");
  const policy = read("src/features/policies/agent-policy-0191-controls.tsx");
  const endpoint = read("src/components/operational/endpoint-control-details.tsx");
  const incidentFields = read("src/features/incidents/components/incident-case-action-fields.tsx");
  assert.doesNotMatch(settings, /0\.51 changes/i);
  assert.doesNotMatch(policy, /P0\/P1/i);
  assert.doesNotMatch(endpoint, /P0 Gate/i);
  assert.doesNotMatch(incidentFields, /Closure reason/i);
  assert.match(endpoint, /Runtime readiness/);
  assert.match(incidentFields, /Resolution reason/);
});
