import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isReviewedNetworkSource, networkSourceManifest } from "../../tools/lib/network-source-boundary.mjs";

test("N1 independent Rust boundary is exact-path and content-hash bound; unknown Agent source still fails", () => {
  const manifest = networkSourceManifest(process.cwd());
  const file = "modules/network-sensor/sensor-source/crates/insideer-network-sensor/Cargo.toml";
  assert.equal(isReviewedNetworkSource(file, readFileSync(file), manifest), true);
  assert.equal(isReviewedNetworkSource(file, Buffer.from("unreviewed replacement"), manifest), false);
  assert.equal(isReviewedNetworkSource("modules/network-sensor/src/unlisted-agent.rs", Buffer.from("fn main() {}"), manifest), false);
  assert.equal(isReviewedNetworkSource("native-agent/src/main.rs", readFileSync(file), manifest), false);
  assert.equal(isReviewedNetworkSource("modules/another-module/Cargo.toml", readFileSync(file), manifest), false);
});
