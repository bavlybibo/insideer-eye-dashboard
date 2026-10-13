import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourceRoot = path.join(root, "src");
const failures = [];
const passes = [];
const check = (name, condition, detail = "") => {
  if (condition) passes.push(name);
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};

function walk(directory) {
  const output = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...walk(full));
    else output.push(full);
  }
  return output;
}

const sourceFiles = walk(sourceRoot).filter((file) => /\.(ts|tsx)$/.test(file));
const rel = (file) => path.relative(sourceRoot, file).split(path.sep).join("/");
const byRelative = new Map(sourceFiles.map((file) => [rel(file), file]));
const importPattern = /(?:from\s+|import\s*\(|require\s*\()\s*["']([^"']+)["']/g;
const edges = new Map([...byRelative.keys()].map((key) => [key, new Set()]));

function resolveImport(from, specifier) {
  let base;
  if (specifier.startsWith("@/")) base = specifier.slice(2);
  else if (specifier.startsWith(".")) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
  } else return undefined;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (byRelative.has(candidate)) return candidate;
  }
  return undefined;
}

for (const [relative, file] of byRelative) {
  const text = fs.readFileSync(file, "utf8");
  for (const match of text.matchAll(importPattern)) {
    const target = resolveImport(relative, match[1]);
    if (target) edges.get(relative).add(target);
  }
}

let sequence = 0;
const stack = [];
const onStack = new Set();
const index = new Map();
const low = new Map();
const cycles = [];
function strongConnect(node) {
  index.set(node, sequence);
  low.set(node, sequence);
  sequence += 1;
  stack.push(node);
  onStack.add(node);
  for (const target of edges.get(node)) {
    if (!index.has(target)) {
      strongConnect(target);
      low.set(node, Math.min(low.get(node), low.get(target)));
    } else if (onStack.has(target)) {
      low.set(node, Math.min(low.get(node), index.get(target)));
    }
  }
  if (low.get(node) === index.get(node)) {
    const component = [];
    while (stack.length) {
      const current = stack.pop();
      onStack.delete(current);
      component.push(current);
      if (current === node) break;
    }
    if (component.length > 1) cycles.push(component);
  }
}
for (const node of edges.keys()) if (!index.has(node)) strongConnect(node);
check(
  "dependency graph has zero circular components",
  cycles.length === 0,
  cycles.map((cycle) => cycle.join(" -> ")).join("; "),
);

const serviceFiles = sourceFiles.filter((file) => rel(file).startsWith("services/"));
const directDbServices = serviceFiles.filter((file) => fs.readFileSync(file, "utf8").includes("getPostgresClient"));
check(
  "direct Postgres access in services does not exceed R8 baseline",
  directDbServices.length <= 55,
  `found ${directDbServices.length}`,
);

const largeFiles = sourceFiles.filter((file) => fs.readFileSync(file, "utf8").split(/\r?\n/).length >= 350);
const canonicalFormattedHotspotCeiling = 18;
check(
  "350+ line architecture hotspots remain within the canonical formatted R8 ceiling",
  largeFiles.length <= canonicalFormattedHotspotCeiling,
  `found ${largeFiles.length}`,
);

const requiredFocusedModules = [
  "components/shared/graph-engine-types.ts",
  "features/incidents/components/incident-case-action.types.ts",
  "types/agent-policy-authoring.ts",
  "repositories/soc/policy.repository.ts",
  "services/insider-risk/response/shared.ts",
  "services/insider-risk/response/request.ts",
  "services/insider-risk/response/transition.ts",
  "services/insider-risk/response/provider-result.ts",
  "services/insider-risk/response/verification.ts",
  "services/endpoint-intelligence/presentation.ts",
  "services/endpoint-intelligence/risk.ts",
  "services/endpoint-intelligence/activity.ts",
  "types/network/core.ts",
  "types/network/graph.ts",
  "types/network/providers.ts",
  "types/network/investigation.ts",
  "types/network/api.ts",
  "types/network/workspace.ts",
];
for (const module of requiredFocusedModules) {
  check(`focused module exists: ${module}`, fs.existsSync(path.join(sourceRoot, module)));
}

const graphGeometry = fs.readFileSync(path.join(sourceRoot, "components/shared/graph-engine-geometry.tsx"), "utf8");
check(
  "graph geometry depends on graph contract, not graph component",
  graphGeometry.includes("graph-engine-types") && !graphGeometry.includes('unified-graph-engine"'),
);
const policyService = fs.readFileSync(path.join(sourceRoot, "services/soc/policy.service.ts"), "utf8");
const policyAuthoring = fs.readFileSync(path.join(sourceRoot, "services/agent-policy-authoring.service.ts"), "utf8");
check(
  "policy services use repository boundary instead of direct Postgres client",
  !policyService.includes("getPostgresClient") && !policyAuthoring.includes("getPostgresClient"),
);
const responseFacade = fs.readFileSync(path.join(sourceRoot, "services/insider-risk/response.service.ts"), "utf8");
check(
  "response workflow facade delegates to focused commands",
  responseFacade.includes("response/request") &&
    responseFacade.includes("response/verification") &&
    responseFacade.split(/\r?\n/).length < 20,
);
const networkFacade = fs.readFileSync(path.join(sourceRoot, "types/network.ts"), "utf8");
check(
  "network public contract is a focused facade",
  networkFacade.includes("network/core") &&
    networkFacade.includes("network/workspace") &&
    networkFacade.split(/\r?\n/).length < 20,
);
const endpointFacade = fs.readFileSync(path.join(sourceRoot, "services/endpoint-intelligence.shared.ts"), "utf8");
check(
  "endpoint intelligence facade separates presentation, risk and activity",
  endpointFacade.includes("endpoint-intelligence/presentation") &&
    endpointFacade.includes("endpoint-intelligence/risk") &&
    endpointFacade.includes("endpoint-intelligence/activity"),
);
check("retired dashboard type island removed", !fs.existsSync(path.join(sourceRoot, "types/dashboard.ts")));

if (failures.length) {
  console.error(`R8 dashboard architecture audit failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`R8 dashboard architecture audit passed (${passes.length}/${passes.length}).`);
console.log(`- ${sourceFiles.length} TS/TSX modules`);
console.log(`- ${cycles.length} circular dependency components`);
console.log(`- ${directDbServices.length} services with direct Postgres access (bounded legacy debt)`);
console.log(`- ${largeFiles.length} modules at or above 350 lines`);
