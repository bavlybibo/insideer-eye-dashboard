import { isCurrentProductRelease } from "../deployment/release-contract.mjs";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read("package.json"));
const checks = [];
const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });

function walk(directory) {
  const absolute = path.join(root, directory);
  const out = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const rel = path.join(directory, entry.name);
    if (entry.isDirectory()) out.push(...walk(rel));
    else if (/\.(tsx|ts)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

const uiFiles = ["src/app/(platform)", "src/components", "src/features"].flatMap(walk);
const uiSources = uiFiles.map((file) => ({ file, source: read(file) }));
const dataState = read("src/components/ui/data-state.tsx");
const copy = read("src/config/data-availability.ts");
const routeError = read("src/components/shared/workspace-route-error.tsx");
const dataTable = read("src/components/ui/data-table.tsx");
const globe = read("src/components/ui/wireframe-dotted-globe.tsx");
const productLoading = read("src/components/shared/product-workspace-skeleton.tsx");
const entityLoading = read("src/components/shared/entity-operations-skeleton.tsx");
const platformLoading = read("src/components/shared/platform-core-skeleton.tsx");

check("R13.5 package version is current", isCurrentProductRelease(pkg.version));
check("DataState is the canonical state renderer", dataState.includes("export function DataState") && dataState.includes("DataStatePresentation"));
check("Canonical zero label is explicit", copy.includes('label: "0 observed"'));
check("Canonical not-collected label is explicit", copy.includes('label: "Not collected"'));
check("Canonical unavailable label is explicit", copy.includes('label: "Unavailable"'));
check("Canonical permission-denied label is explicit", copy.includes('label: "Permission denied"'));
check("Canonical error label is explicit", copy.includes('label: "Error"'));
check("Canonical loading label is explicit", copy.includes('label: "Loading"'));
check("Zero, filtered results and not-collected remain semantically distinct", copy.includes("requested coverage is complete") && copy.includes("none match the current filters") && copy.includes("No authoritative collection source"));
check("Canonical state renderer supports panel and overlay presentation", dataState.includes('"panel" | "overlay"') && dataState.includes('presentation === "overlay"'));
check("Canonical state renderer exposes busy/live semantics", dataState.includes("aria-busy") && dataState.includes("aria-live"));
check("Legacy EmptyState implementation removed", !exists("src/components/ui/empty-state.tsx"));
check("Legacy ContentState implementation removed", !exists("src/components/shared/content-state.tsx"));
check("Legacy StatePanel implementation removed", !exists("src/components/experience/state-panel.tsx"));
check("Workspace route errors use DataState", routeError.includes("<DataState") && routeError.includes('state="error"'));
check("Every platform error route uses the canonical route error", walk("src/app/(platform)").filter((file) => file.endsWith("error.tsx")).every((file) => read(file).includes("WorkspaceRouteError")));
check("Loading compatibility components render DataState", [productLoading, entityLoading, platformLoading].every((source) => source.includes("<DataState") && source.includes('state="loading"')));
check("Every platform loading route uses a canonical loading component", walk("src/app/(platform)").filter((file) => file.endsWith("loading.tsx")).every((file) => /ProductWorkspaceSkeleton|EntityOperationsSkeleton|PlatformCoreSkeleton/.test(read(file))));
check("Platform loading routes no longer implement custom pulse skeletons", walk("src/app/(platform)").filter((file) => file.endsWith("loading.tsx")).every((file) => !/animate-pulse|@\/components\/ui\/skeleton/.test(read(file))));
check("DataTable default is truth-safe without source evidence", dataTable.includes('<DataState compact state="unknown" title="No rows to display"') && dataTable.includes("did not receive enough source-state evidence"));
check("Explicit DataTable empty renderers use DataState", uiSources.every(({ source }) => !/emptyState=\{<(?!DataState\b)/.test(source)));
check("Endpoint local PanelState renderer removed", !read("src/components/operational/endpoint-control-security-panels.tsx").includes("function PanelState"));
check("Globe loading uses canonical state renderer", globe.includes('state="loading"') && globe.includes('title="Loading geographic reference"'));
check("Globe unavailable state uses canonical state renderer", globe.includes('state="provider-unavailable"') && globe.includes('title="Geographic reference unavailable"'));
check("Endpoint readiness language is product-facing", read("src/components/operational/endpoint-control-details.tsx").includes('label: "Runtime readiness"') && !read("src/components/operational/endpoint-control-details.tsx").includes('label: "P0 Gate"'));
check("Settings UI no longer exposes release-number language", !read("src/features/settings/components/focused-settings-panel.tsx").includes("0.51 changes"));
check("Policy UI no longer exposes P0/P1 language", !read("src/features/policies/agent-policy-0191-controls.tsx").includes("P0/P1"));
check("Incident UI uses case-completion language", read("src/features/incidents/components/incident-case-action-fields.tsx").includes("Resolution reason") && !read("src/features/incidents/components/incident-case-action-fields.tsx").includes("Closure reason"));
check("User-facing Agent copy is version-neutral", !uiSources.some(({ source }) => />[^<]*Agent 0\.[0-9][^<]*</i.test(source)));
check("User-facing migration copy is implementation-neutral", !uiSources.some(({ source }) => />[^<]*Migration\s+\d+[^<]*</i.test(source)));

const userFacingSource = uiSources.map(({ source }) => source).join("\n");
const forbiddenVisiblePatterns = [
  /P0 Gate/i,
  /P0 runtime (?:gate|evidence)/i,
  /P0\/P1/i,
  /\bR7\b[^\n]*(?:support|compatibility|release)/i,
  /0\.51 changes/i,
  /GA harness/i,
  /P2 scale harness/i,
  /Closure reason/i,
  /final closure/i,
  /verification or closure/i,
  /closure transitions/i,
  /closure metadata/i,
  /response or closure/i,
];
check("Release and engineering jargon is absent from user-facing copy", forbiddenVisiblePatterns.every((pattern) => !pattern.test(userFacingSource)));

const failed = checks.filter((item) => !item.ok);
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"} ${item.name}`);
console.log(`\nR13.5 Product Language & States audit: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) process.exit(1);
