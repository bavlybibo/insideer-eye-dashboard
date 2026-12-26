import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(path, "utf8");
const truth = read("src/components/experience/security-truth.tsx");
const css = read("src/styles/design-system.css");
const queue = [
  read("src/features/alerts/alerts-workspace.tsx"),
  read("src/features/alerts/alerts-queue-table.tsx"),
  read("src/features/alerts/alerts-context-rail.tsx"),
].join("\n");
const detail = [
  read("src/app/(platform)/alerts/[fingerprint]/page.tsx"),
  read("src/features/alerts/alert-investigation-context.tsx"),
  read("src/features/alerts/alert-evidence-sections.tsx"),
  read("src/features/alerts/alert-operational-sections.tsx"),
].join("\n");
const endpoint = [
  read("src/components/operational/endpoint-control-workspace.tsx"),
  read("src/components/operational/endpoint-action-rail.tsx"),
  read("src/features/alerts/alert-exact-instance-response.tsx"),
].join("\n");

test("1. Truth Bar exposes explicit security truth states", () => {
  assert.match(truth, /data-testid="truth-bar"/);
  assert.match(truth, /verified.*info.*warning.*danger.*unavailable.*simulated/s);
  assert.match(read("src/app/(platform)/page.tsx"), /<TruthBar/);
  assert.match(queue, /<TruthBar/);
});

test("2. dual-time truth never merges detection and current facts", () => {
  assert.match(truth, /At detection/);
  assert.match(truth, /Time changed, evidence did not/);
  assert.match(truth, /label="Now"/);
  assert.match(detail, /never replaces the frozen detection-time snapshot/);
});

test("3. provenance renders only caller-supplied steps and marks missing stages", () => {
  assert.match(truth, /steps\.map/);
  assert.match(truth, /data-provenance-state/);
  assert.match(detail, /Source event/);
  assert.match(detail, /Detection evidence/);
  assert.match(detail, /Verified receipt/);
});

test("4. decision strip is present on command, alert detail and detection lab", () => {
  assert.match(truth, /data-testid="decision-strip"/);
  assert.match(read("src/app/(platform)/page.tsx"), /<DecisionStrip/);
  assert.match(detail, /label="Decision strip"/);
  assert.match(read("src/features/soc/detection-engineering-workspace.tsx"), /label="Engineering decision"/);
});

test("5. response readiness exposes named preflight checks", () => {
  assert.match(truth, /READY.*BLOCKED.*APPROVAL REQUIRED.*STALE TARGET.*UNVERIFIED/s);
  for (const label of [
    "Target",
    "Authority",
    "Capability",
    "Observation",
    "Policy",
    "Approval",
    "Evidence",
    "Freshness",
  ]) {
    assert.match(endpoint, new RegExp(`label: "${label}"`));
  }
  assert.match(detail, /PID plus start time unavailable/);
});

test("6. analyst dense and comfortable modes preserve the same queue", () => {
  assert.match(queue, /"comfortable" \| "dense"/);
  assert.match(queue, /Analyst Dense/);
  assert.match(queue, /density=\{density\}/);
  const toggle = read("src/components/shared/workspace-display-toggle.tsx");
  assert.match(toggle, /interfaceDensity/);
  assert.match(toggle, /Switch to comfortable density/);
  assert.match(toggle, /Switch to compact density/);
  assert.match(toggle, /Dense is available in Settings/);
});

test("7. context rail and origin continuity are explicit", () => {
  assert.match(truth, /data-testid="context-rail"/);
  assert.match(queue, /<ContextRail/);
  assert.match(detail, /const origin = encodeURIComponent/);
  const navigation = read("src/components/layout/context-navigation.tsx");
  assert.match(navigation, /context-origin-link/);
  assert.match(navigation, /Return to investigation origin/);
});

test("8. detection queue supports keyboard movement without capturing form controls", () => {
  assert.match(queue, /ArrowDown.*ArrowUp.*Home.*End/);
  assert.match(queue, /input,textarea,select,button,a/);
  assert.match(queue, /event\.preventDefault/);
  assert.match(queue, /tabIndex=\{0\}/);
});

test("9. responsive rules retain truth, decision and readiness", () => {
  assert.match(css, /@media\s*\(max-width:\s*1023px\)[\s\S]*\.ie-context-rail/);
  assert.match(css, /@media\s*\(max-width:\s*639px\)[\s\S]*\.ie-truth-bar/);
  assert.match(css, /\.ie-response-readiness ul[\s\S]*grid-template-columns:\s*1fr/);
  assert.doesNotMatch(css, /hidden[^}]*ie-(?:truth|decision|response)/);
});

test("10. reduced motion remains a global accessibility boundary", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /animation-duration:\s*0?\.001ms/);
  const loginVisual = read("src/features/auth/components/login-intelligence-visual.tsx");
  assert.match(loginVisual, /useReducedMotion/);
  assert.doesNotMatch(loginVisual, /initial=\{reduced/);
});

test("11. legacy, unavailable, degraded and simulated states remain named", () => {
  assert.match(queue, /Legacy/);
  assert.match(queue, /Unavailable/);
  assert.match(detail, /Structured DetectionEvidenceV1 unavailable for this historical alert/);
  assert.match(read("src/features/alerts/detection-evidence-view-model.ts"), /Simulated \/ demo/);
  assert.match(read("src/features/alerts/detection-evidence-view-model.ts"), /degraded/);
});

test("12. login trust surface stays concise and endpoint-grounded", () => {
  const login = read("src/features/auth/components/login-intelligence-visual.tsx");
  assert.match(login, /Security decisions, grounded in endpoint truth/);
  assert.match(login, /Observe\. Understand\. Respond\. Verify\./);
  assert.match(login, />\s*INSIDEER EYE\s*</);
  assert.doesNotMatch(login, /Identity → Session → Policy → Audit|login-proof-node|Secure access gateway/);
  assert.match(css, /@media\s*\(max-width:\s*1023px\)[\s\S]*\.login-signal-field\s*{[\s\S]*display:\s*none/);
});

test("13. Wave 1 pages have distinct signatures", () => {
  assert.match(read("src/app/(platform)/page.tsx"), /Security overview/);
  assert.match(queue, /Triage Cockpit|Detection queue truth/);
  assert.match(detail, /Evidence spine/);
  assert.match(endpoint, /Endpoint Operational Twin/);
  assert.match(read("src/features/soc/detection-engineering-workspace.tsx"), /Detection Lab/);
});
