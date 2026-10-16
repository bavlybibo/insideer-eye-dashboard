import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const team = read("src/features/users/components/team-roster-workspace.tsx");
const userDetail = read("src/app/(platform)/users/[userId]/page.tsx");
const user360 = read("src/services/user-360.service.ts");
const navigation = read("src/components/layout/context-navigation.tsx");
const graphWorkspace = read("src/features/soc/soc-entity-graph-workspace.tsx");
const graphEngine = read("src/components/shared/unified-graph-engine.tsx");
const graphRail = read("src/features/soc/entity-graph-context-rail.tsx");
const styles = read("src/styles/design-system.css");

test("S0.1 Team entries link to canonical User 360 with origin continuity", () => {
  assert.match(
    team,
    /href={`\/users\/\$\{encodeURIComponent\(selected\.id\)\}\?origin=\$\{encodeURIComponent\("\/team"\)\}`}/,
  );
  assert.match(team, /Open User 360/);
  assert.match(team, /Endpoint Control/);
});

test("S0.1 User 360 remains server-authorized and service-backed", () => {
  assert.match(userDetail, /hasPermission\(operator\.role, "users\.view"\)/);
  assert.match(userDetail, /getUser360\(userId, operator\)/);
  assert.match(user360, /getDirectoryUserById\(userId, scope\)/);
  assert.match(read("src/services/user.service.ts"), /item\.id === decodeURIComponent\(userId\)/);
});

test("S0.1 context navigation validates and exposes the Team origin", () => {
  assert.match(navigation, /candidate\.startsWith\("\/"\) && !candidate\.startsWith\("\/\/"\)/);
  assert.match(navigation, /Return to investigation origin/);
});

test("S0.1 Entity Graph delegates visible detail to its investigation rail", () => {
  assert.match(graphWorkspace, /detailsMode="external"/);
  assert.match(graphWorkspace, /entity-graph-focused-engine/);
  assert.match(graphRail, /Relationship investigation/);
  assert.match(graphRail, /Supporting source references/);
});

test("S0.1 graph engine preserves integrated consumers and external accessibility", () => {
  assert.match(graphEngine, /detailsMode = "integrated"/);
  assert.match(graphEngine, /detailsMode === "integrated"/);
  assert.match(graphEngine, /Details are available in the relationship investigation panel/);
  assert.match(graphEngine, /aria-live="polite"/);
  assert.match(graphEngine, /activeRenderedEdges = showEdges \? activeEdges : \[\]/);
  assert.match(graphEngine, /renderedEdges\.length} visible relationships/);
});

test("S0.1 focused graph geometry is bounded without a fixed dead region", () => {
  assert.doesNotMatch(styles, /\.entity-graph-canvas \.unified-graph \{[^}]*min-height: 39rem/s);
  assert.match(styles, /\.entity-graph-canvas \.unified-graph-viewport \{[^}]*height: clamp\(24rem, 42vw, 30rem\)/s);
  assert.match(styles, /\.is-compact-scope \.unified-graph-viewport \{[^}]*height: clamp\(20rem, 34vw, 24rem\)/s);
  assert.match(styles, /\.unified-graph-tools \{[^}]*width: 100%[^}]*flex-wrap: wrap/s);
  assert.match(
    styles,
    /@media \(min-width: 1280px\) \{\s*\.unified-graph-header \{[^}]*flex-direction: row[^}]*\}[\s\S]*?\.unified-graph-tools \{[^}]*width: auto[^}]*flex-wrap: nowrap/s,
  );
  assert.match(
    styles,
    /\.entity-graph-focused-engine \.unified-graph-header \{[^}]*flex-direction: column[^}]*align-items: stretch/s,
  );
  assert.match(styles, /\.entity-graph-focused-engine \.unified-graph-tools \{[^}]*width: 100%[^}]*flex-wrap: wrap/s);
});

test("S0.1 semantic zoom and criticality truth remain intact", () => {
  assert.match(graphEngine, /semanticDetail = zoom < 0\.82 \? "overview" : zoom < 1\.22 \? "focus" : "forensic"/);
  assert.match(graphWorkspace, /Criticality = explicit business tier/);
  assert.match(graphRail, /criticalityLabel\(node\)/);
});
