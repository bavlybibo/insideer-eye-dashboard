import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("A2D4 P2.1 keeps login authority intact while making emergency access secondary", () => {
  const login = read("src/features/auth/components/login-experience.tsx");

  assert.match(login, /useState\(false\)/);
  assert.match(login, /aria-controls="emergency-access-panel"/);
  assert.match(login, /aria-label="Emergency break-glass access"/);
  assert.match(login, /Organization SSO is not configured for this environment/);
  assert.match(login, /emergencyDisabledReason/);
  assert.match(login, /aria-describedby="emergency-submit-help"/);
  assert.match(login, /breakGlassReason: breakGlassReason\.trim\(\)/);
  assert.match(login, /rememberMe: false/);
  assert.match(login, /router\.replace\(result\.redirectTo\)/);
  assert.match(login, /\/api\/auth\/oidc\/start/);
  assert.doesNotMatch(login, /rememberMe:\s*true|localStorage|sessionStorage/);
});

test("A2D4 P2.1 presents a restrained responsive brand field with reduced-motion coverage", () => {
  const visual = read("src/features/auth/components/login-intelligence-visual.tsx");
  const styles = read("src/styles/design-system.css");

  assert.match(visual, /Security decisions, grounded in endpoint truth/);
  assert.match(visual, /Governed access/);
  assert.match(visual, /Audited sessions/);
  assert.match(visual, /Policy enforced/);
  assert.doesNotMatch(visual, /login-proof-node|Access verified|Secure access gateway/);
  assert.match(styles, /\.auth-login-composition\s*{[\s\S]*grid-template-columns:\s*minmax\(0, 1\.18fr\) minmax\(28rem, 0\.82fr\)/);
  assert.match(styles, /@media \(max-width: 640px\)[\s\S]*\.auth-login-composition \.auth-signin-surface\s*{[\s\S]*padding:\s*1rem/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.login-signal-lines \.login-signal-active-path\s*{[\s\S]*animation:\s*none/);
});
