import assert from "node:assert/strict";
import test from "node:test";
import {
  currentRelease,
  isCurrentProductRelease,
  validateReleaseIdentity,
  synchronizeReleaseMetadata,
} from "../../deployment/release-contract.mjs";
const manifest = { name: "insideer-eye", private: true, version: "1.2.3-preview.1" };
const lock = { name: manifest.name, version: manifest.version, packages: { "": { version: manifest.version } } };
test("release identity derives from package and exact locked root, not historical allowlists", () => {
  assert.equal(validateReleaseIdentity(manifest, lock).version, manifest.version);
  assert.equal(isCurrentProductRelease(currentRelease.version), true);
  assert.equal(isCurrentProductRelease("0.63.3-r13.5-product-language-states"), false);
  assert.throws(() => validateReleaseIdentity(manifest, { ...lock, version: "1.2.2" }), /LOCK_IDENTITY/);
  assert.throws(
    () => validateReleaseIdentity(manifest, { ...lock, packages: { "": { version: "1.2.2" } } }),
    /LOCK_IDENTITY/,
  );
});
test("release identity rejects wrong product, public manifest and malformed version", () => {
  for (const change of [{ name: "other" }, { private: false }, { version: "x" }, { version: "1.2.3\n" }])
    assert.throws(() => validateReleaseIdentity({ ...manifest, ...change }, lock), /RELEASE_/);
});
test("all derived distribution version metadata matches the single authority without writes", () => {
  assert.deepEqual(synchronizeReleaseMetadata(), []);
});
