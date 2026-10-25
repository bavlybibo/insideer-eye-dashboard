import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import assert from "node:assert/strict";
import { networkSourceManifest } from "../lib/network-source-boundary.mjs";
import { addedNetworkSource } from "../lib/network-source-profile.mjs";

const root = process.cwd();
const moduleRoot = path.join(root, "modules/network-sensor");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const original = readFileSync("qualification/a2d6-n1/NETWORK_CLEAN_SOURCE.sha256", "utf8");
assert.equal(sha(original), "baf81ecef2ff446b66682ac1413a1484ba3c6dbf80963df768b590a00ebe053b");
const baseline = original.trim().split("\n").map((row) => row.slice(66));
const added = addedNetworkSource;
const allowed = [...baseline, ...added].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Imported source may not contain links");
    return entry.isDirectory() ? walk(absolute) : [path.relative(moduleRoot, absolute).replaceAll("\\", "/")];
  });
}
assert.deepEqual(walk(moduleRoot).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))), allowed);
const manifest = allowed.map((file) => `${sha(readFileSync(path.join(moduleRoot, file)))}  ${file}\n`).join("");
writeFileSync("qualification/a2d6-n1/NETWORK_INTEGRATION_SOURCE.sha256", manifest);
networkSourceManifest(root);
console.log(JSON.stringify({ files: allowed.length, originalImportedFiles: 166, addedNetworkFoundationFiles: 3, sourceManifestSha256: sha(manifest), scope: "REVIEWED_CANDIDATE_BYTES_ONLY_NOT_QUALIFICATION_PASS" }));
