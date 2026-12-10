import { isCurrentProductRelease } from "../deployment/release-contract.mjs";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const failures = [];
let passed = 0;
function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
function walk(dir, extension) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, extension));
    else if (!extension || full.endsWith(extension)) out.push(full);
  }
  return out;
}
const cssFiles = walk(join(root, "src"), ".css");
const cssNames = cssFiles.map((p) => relative(root, p).replaceAll("\\", "/")).sort();
const globals = readFileSync(join(root, "src/app/globals.css"), "utf8");
const design = readFileSync(join(root, "src/styles/design-system.css"), "utf8");
const allCss = cssFiles.map((p) => readFileSync(p, "utf8")).join("\n");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

function topLevelQualifiedSelectors(css) {
  const selectors = [];
  let depth = 0;
  let start = 0;
  let quote = null;
  let comment = false;
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    const next = css[index + 1];
    if (comment) {
      if (char === "*" && next === "/") {
        comment = false;
        index += 1;
      }
      continue;
    }
    if (!quote && char === "/" && next === "*") {
      comment = true;
      index += 1;
      continue;
    }
    if (quote) {
      if (char === "\\") {
        index += 1;
        continue;
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "{" && depth === 0) {
      const raw = css
        .slice(start, index)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .trim();
      if (raw && !raw.startsWith("@")) selectors.push(raw.replace(/\s+/g, " "));
      depth = 1;
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth = Math.max(0, depth - 1);
      if (depth === 0) start = index + 1;
      continue;
    }
    if (char === ";" && depth === 0) start = index + 1;
  }
  return selectors;
}

check(
  "R13.2 release lineage is current",
  isCurrentProductRelease(pkg.version),
);
check("CSS source surface has one canonical base and two bounded workspace layers", cssFiles.length === 4, cssNames.join(", "));
check(
  "Only the explicit canonical CSS ownership files remain",
  JSON.stringify(cssNames) === JSON.stringify(["src/app/globals.css", "src/styles/analyst-workspace.css", "src/styles/design-system.css", "src/styles/operations.css"]),
);
check("Workspace CSS layers retain cascade order", globals.indexOf("design-system.css") < globals.indexOf("analyst-workspace.css") && globals.indexOf("analyst-workspace.css") < globals.indexOf("operations.css"));
check("globals.css imports Tailwind", globals.includes('@import "tailwindcss"'));
check("globals.css imports the unified design system", globals.includes('@import "../styles/design-system.css"'));
check("Unified design system has no nested CSS imports", !/@import\s/i.test(design));
check("No !important remains in product CSS", !/!important/i.test(allCss));
check("No explicit 9–11px font-size remains", !/font-size\s*:\s*(?:9|10|11)px\b/i.test(allCss));
check("No sub-12px rem font-size remains", !/font-size\s*:\s*(?:0\.[0-6]\d*|0\.7[0-4])rem\b/i.test(allCss));
check(
  "Canonical spacing scale exists",
  ["--space-1", "--space-2", "--space-3", "--space-4", "--space-5", "--space-6", "--space-8"].every((token) =>
    design.includes(token),
  ),
);
check(
  "Canonical radius scale exists",
  ["--radius-sm", "--radius-md", "--radius-lg", "--radius-xl", "--radius-2xl"].every((token) => design.includes(token)),
);
check(
  "Canonical typography tokens exist",
  ["--font-metadata", "--font-secondary", "--font-operational", "--font-card-title", "--font-section-title"].every(
    (token) => design.includes(token),
  ),
);
check(
  "Canonical shadow scale exists",
  ["--shadow-xs", "--shadow-sm", "--shadow-md", "--shadow-lg"].every((token) => design.includes(token)),
);
check(
  "Legacy radius aliases resolve to canonical tokens",
  /--ie-radius\s*:\s*var\(--radius-md\)/.test(design) &&
    /--signature-radius\s*:\s*var\(--radius-md\)/.test(design) &&
    /--living-radius\s*:\s*var\(--radius-lg\)/.test(design),
);
check(
  "Legacy shadow aliases resolve to canonical tokens",
  /--shadow-premium\s*:\s*var\(--shadow-md\)/.test(design) &&
    /--shadow-command\s*:\s*var\(--shadow-md\)/.test(design) &&
    /--ie-shadow-floating\s*:\s*var\(--shadow-md\)/.test(design),
);
check(
  "Canonical focus contract is present",
  design.includes(":focus-visible") && /outline\s*:\s*2px\s+solid\s+var\(--ring\)/.test(design),
);
check(
  "Reduced-motion fallback is part of the design system",
  design.includes("@media (prefers-reduced-motion: reduce)"),
);
check(
  "Legacy CSS source directories are removed",
  !cssNames.some((p) => /src\/styles\/(?:v25|features|signature|product|workspaces)\//.test(p)),
);
check(
  "Consolidated stylesheet retains source provenance markers",
  (design.match(/\/\* source: src\/styles\//g) ?? []).length >= 50,
);

const topLevelSelectors = topLevelQualifiedSelectors(design);
const selectorCounts = new Map();
for (const selector of topLevelSelectors) selectorCounts.set(selector, (selectorCounts.get(selector) ?? 0) + 1);
const duplicateTopLevelSelectors = [...selectorCounts.entries()].filter(([, count]) => count > 1);
check(
  "No repeated top-level selector definitions remain",
  duplicateTopLevelSelectors.length === 0,
  duplicateTopLevelSelectors.map(([selector, count]) => `${selector}×${count}`).join(", "),
);

console.log(`\nR13.2 Design System Audit: ${passed}/${passed + failures.length} PASS`);
if (failures.length) {
  console.error("\nFailures:");
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
