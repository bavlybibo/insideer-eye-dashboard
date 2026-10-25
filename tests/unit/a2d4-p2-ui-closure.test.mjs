import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("A2D4 P2 bounds label discovery and uses wide EPM space without changing authority", () => {
  const epm = read("src/features/remediation/endpoint-privilege-panel.tsx");
  const sidebar = read("src/components/layout/sidebar.tsx");
  const userMenu = read("src/components/shared/user-menu.tsx");
  const styles = read("src/styles/design-system.css");

  assert.match(epm, /endpoint-privilege-primary/);
  assert.match(epm, /endpoint-privilege-region/);
  assert.match(epm, /endpoint-privilege-rail/);
  assert.match(styles, /@media \(min-width: 1600px\)[\s\S]*\.endpoint-privilege-primary \{[\s\S]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.endpoint-privilege-rail \{[\s\S]*repeat\(auto-fit, minmax\(19rem, 1fr\)\)/);
  assert.match(sidebar, /aria-label=\{collapsed \? item\.label : undefined\}/);
  assert.match(sidebar, /title=\{item\.disabledReason \?\? item\.label\}/);
  assert.match(userMenu, /w-\[min\(20rem,calc\(100vw-1rem\)\)\]/);
  assert.match(userMenu, /title=\{user\.name\}/);
  assert.match(userMenu, /title=\{user\.email\}/);
  assert.doesNotMatch(epm, /permission|provider[A-Z].*=|fetch\([^\)]*privilege\/capabilit/i);
});
