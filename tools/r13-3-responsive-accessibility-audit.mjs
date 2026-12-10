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
function walk(dir, endings) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, endings));
    else if (endings.some((ending) => full.endsWith(ending))) out.push(full);
  }
  return out;
}
const sourceFiles = walk(join(root, "src"), [".ts", ".tsx", ".css"]);
const tsxFiles = sourceFiles.filter((p) => p.endsWith(".tsx"));
const sourceText = sourceFiles.map((p) => readFileSync(p, "utf8")).join("\n");
const rawTableFiles = tsxFiles.filter((p) => /<table(?:\s|>)/.test(readFileSync(p, "utf8")));
const dataTablePath = join(root, "src/components/ui/data-table.tsx");
const dataTable = readFileSync(dataTablePath, "utf8");
const globe = readFileSync(join(root, "src/components/ui/wireframe-dotted-globe.tsx"), "utf8");
const home = readFileSync(join(root, "src/app/(platform)/page.tsx"), "utf8");
const design = readFileSync(join(root, "src/styles/design-system.css"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

check(
  "R13.3 release lineage is current",
  isCurrentProductRelease(pkg.version),
);
check(
  "Exactly one native table primitive remains",
  rawTableFiles.length === 1,
  rawTableFiles.map((p) => relative(root, p)).join(", "),
);
check("Native table is isolated to DataTable", rawTableFiles[0] === dataTablePath);
check(
  "DataTable provides responsive mobile cards",
  dataTable.includes("data-table-mobile-list") && dataTable.includes("md:hidden"),
);
check("DataTable preserves optional dedicated mobile experiences", dataTable.includes("hideMobile"));
check(
  "DataTable exposes semantic table labeling",
  dataTable.includes("aria-label={ariaLabel}") || dataTable.includes("ariaLabel"),
);
check(
  "DataTable row actions support keyboard-accessible buttons",
  dataTable.includes("<Button") && dataTable.includes('type="button"'),
);
check("No Tailwind 9–11px text utilities remain", !/text-\[(?:9|10|11)px\]/.test(sourceText));
check("No CSS 9–11px font-size remains", !/font-size\s*:\s*(?:9|10|11)px\b/i.test(design));
check(
  "Global focus-visible contract exists",
  design.includes(":focus-visible") && /outline-offset\s*:\s*3px/.test(design),
);
check("Global reduced-motion contract exists", design.includes("@media (prefers-reduced-motion: reduce)"));
check("Globe observes reduced-motion preference", globe.includes('matchMedia("(prefers-reduced-motion: reduce)")'));
check("Globe pauses when offscreen", globe.includes("IntersectionObserver"));
check("Globe pauses when document is hidden", globe.includes('document.visibilityState !== "visible"'));
check("Globe is keyboard focusable", globe.includes("tabIndex={0}"));
check(
  "Globe supports arrow-key rotation",
  globe.includes('event.key === "ArrowLeft"') &&
    globe.includes('event.key === "ArrowRight"') &&
    globe.includes('event.key === "ArrowUp"') &&
    globe.includes('event.key === "ArrowDown"'),
);
check("Globe supports keyboard zoom", globe.includes('event.key === "+"') && globe.includes('event.key === "-"'));
check(
  "Globe does not register a wheel handler",
  !/addEventListener\(["']wheel["']/.test(globe) && !/onWheel=/.test(globe),
);
check("Globe pointer interaction allows page pan", globe.includes("touch-pan-y") && !globe.includes("touch-none"));
check("Globe labels land dots truthfully", globe.includes("not endpoint locations"));
check("Homepage labels globe as geographic reference", home.includes("Geographic reference"));
check(
  "Globe interaction help is programmatically associated",
  globe.includes('aria-describedby="globe-interaction-help"') && globe.includes('id="globe-interaction-help"'),
);

console.log(`\nR13.3 Responsive & Accessibility Audit: ${passed}/${passed + failures.length} PASS`);
if (failures.length) {
  console.error("\nFailures:");
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
