import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
const require = createRequire(import.meta.url);
const { lifecycle, workspace, command } = require("../helpers/render-agent-command.cjs");
test("completed command shows all seven lifecycle stages complete", () => {
  const html = lifecycle("completed");
  assert.equal((html.match(/data-mode="complete"/gu) || []).length, 7);
  assert(!html.includes('data-mode="current"'));
  assert(!html.includes('data-mode="future"'));
});
test("running command retains a current stage and does not claim completion", () => {
  const html = lifecycle("running");
  assert.equal((html.match(/data-mode="complete"/gu) || []).length, 4);
  assert.equal((html.match(/data-mode="current"/gu) || []).length, 1);
  assert.equal((html.match(/data-mode="future"/gu) || []).length, 2);
});
for (const state of ["failed", "cancelled", "expired", "rolled_back"])
  test(state + " shows explicit terminal state without inventing prior success stages", () => {
    const html = lifecycle(state);
    assert(html.includes("Command state: " + state.replaceAll("_", " ")));
    assert(!html.includes('data-mode="complete"'));
    assert(html.includes("recorded timeline"));
  });
test("command metadata has wrapping layout and truthful source text", () => {
  const html = workspace();
  assert(html.includes(command.id));
  assert(html.includes("6 immutable transitions"));
  assert(html.includes("Verification evidence stored"));
  assert(html.includes("Synthetic result display fixture."));
  assert(html.includes("gap-x-4 gap-y-2"));
  assert(html.includes("break-all"));
  assert(html.includes("cannot create Agent commands"));
});
test("offline command creation remains disabled", () => {
  const html = workspace(true);
  assert(html.includes("Endpoint is offline"));
  assert(html.includes('disabled=""'));
});
