import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { networkWorkspaceLoader } from "../network-workspace-loader.mjs";

const load = networkWorkspaceLoader(), fixture = load("tests/fixtures/network-workspace.ts");
const { NetworkWorkspace } = load("src/features/network-workspace/network-workspace.tsx");
const { ObservationDetail } = load("src/features/network-workspace/observation-detail.tsx");
const render = (scene = "mixed") => renderToStaticMarkup(createElement(NetworkWorkspace, { model: fixture.createNetworkWorkspaceFixture(scene).model }));

test("N2 actual workspace renders three textual provenance classes and a coherent read-only ledger", () => {
  const html = render();
  for (const label of ["Endpoint Agent", "Network Sensor", "Correlated", "Observation ledger", "Source", "Category", "Simulated observations present"]) assert.ok(html.includes(label));
  assert.equal((html.match(/<h1/g) ?? []).length, 1); assert.doesNotMatch(html, /private_.*do_not_render|Create incident|Promote alert|Inspected encrypted traffic/);
});

test("N2 actual details show passive metadata, correlation uncertainty and simulation without invented pivots", () => {
  const { model } = fixture.createNetworkWorkspaceFixture();
  for (const kind of ["flow", "dns", "tls", "asset", "correlation", "sensor_health", "detection"]) {
    const row = model.records.find((record) => record.kind === kind);
    const html = renderToStaticMarkup(createElement(ObservationDetail, { record: row, records: model.records, onClose() {}, onSelect() {} }));
    assert.match(html, /Source observation ID/); assert.match(html, /Received/); assert.match(html, /Completeness/);
    const labels = [...html.matchAll(/<dt[^>]*>(.*?)<\/dt>/g)].map((match) => match[1]);
    assert.equal(new Set(labels).size, labels.length, "Detail labels/React keys must be unambiguous");
    assert.doesNotMatch(html, /href="\/agents|href="\/devices|href="\/users/);
  }
});

test("N2 empty and partial failure copy is explicit and retains other provider rows", () => {
  assert.match(render("disabled"), /Network Sensor is disabled/);
  assert.match(render("not-configured"), /No Network Sensor is configured/);
  assert.match(render("empty"), /No network visibility established/);
  assert.match(render("network-failure"), /Other provider data is preserved/);
  assert.match(render("network-failure"), /data-source-class="AGENT_DERIVED"/);
  assert.match(render("correlation-failure"), /Correlated<\/span> · unavailable/);
});

test("N2 loading/status/filter/table/dialog controls carry semantic labels and responsive ownership", () => {
  const html = render("loading");
  assert.match(html, /aria-busy="true"/); assert.match(html, /aria-label="Network views"/);
  assert.match(html, /Source<select/); assert.match(html, /aria-labelledby="network-observation-title"/);
  const source = readFileSync("src/features/network-workspace/network-workspace.tsx", "utf8");
  const ledger = readFileSync("src/features/network-workspace/observation-ledger.tsx", "utf8");
  assert.match(source, /focus-visible/); assert.match(ledger, /DataTable/); assert.match(ledger, /desktopWrapperClassName="relative max-w-full"/);
});

test("N2 endpoint overview keeps original socket groups/pivots and no longer claims empty-listener availability", () => {
  const f = fixture.createNetworkWorkspaceFixture("disabled");
  const Component = load("src/features/network-workspace/endpoint-network-overview.tsx").EndpointNetworkOverview;
  const html = renderToStaticMarkup(createElement(Component, { data: f.data, directory: f.directory }));
  for (const label of ["Process to destination", "Endpoint socket observations", "Listening surface", "Process surface", "No listener observations"]) assert.ok(html.includes(label));
  assert.doesNotMatch(html, /source is available and returned zero/);
});
