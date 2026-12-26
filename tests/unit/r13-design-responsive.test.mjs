import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), "utf8");
function walk(dir, endings) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, endings));
    else if (endings.some((ending) => full.endsWith(ending))) out.push(full);
  }
  return out;
}

test("R13.2 keeps one canonical design system with explicit bounded workspace layers", () => {
  const css = walk(join(root, "src"), [".css"]);
  assert.deepEqual(css.map((p) => p.replaceAll("\\", "/").slice(p.replaceAll("\\", "/").indexOf("/src/") + 1)).sort(), [
    "src/app/globals.css",
    "src/styles/analyst-workspace.css",
    "src/styles/design-system.css",
    "src/styles/operations.css",
  ]);
  assert.match(read("src/app/globals.css"), /design-system\.css/);
  assert.doesNotMatch(css.map((p) => readFileSync(p, "utf8")).join("\n"), /!important/i);
});

test("R13.2 canonical tokens replace tiny typography and legacy surface aliases", () => {
  const design = read("src/styles/design-system.css");
  assert.match(design, /--font-metadata:\s*0?\.75rem/);
  assert.match(design, /--radius-lg:\s*1rem/);
  assert.match(design, /--shadow-md:/);
  assert.doesNotMatch(design, /font-size\s*:\s*(?:9|10|11)px\b/i);
});

test("R13.3 isolates native table markup to DataTable", () => {
  const tsx = walk(join(root, "src"), [".tsx"]);
  const raw = tsx.filter((p) => /<table(?:\s|>)/.test(readFileSync(p, "utf8")));
  assert.equal(raw.length, 1);
  assert.ok(raw[0].replaceAll("\\", "/").endsWith("src/components/ui/data-table.tsx"));
});

test("R13.3 removes explicit 9–11px Tailwind typography", () => {
  const source = walk(join(root, "src"), [".ts", ".tsx"])
    .map((p) => readFileSync(p, "utf8"))
    .join("\n");
  assert.doesNotMatch(source, /text-\[(?:9|10|11)px\]/);
});

test("R13.3 globe supports reduced motion, visibility pause and keyboard operation", () => {
  const globe = read("src/components/ui/wireframe-dotted-globe.tsx");
  assert.match(globe, /prefers-reduced-motion/);
  assert.match(globe, /IntersectionObserver/);
  assert.match(globe, /tabIndex=\{0\}/);
  assert.match(globe, /ArrowLeft/);
  assert.match(globe, /not endpoint locations/);
  assert.doesNotMatch(globe, /addEventListener\(["']wheel["']/);
});
