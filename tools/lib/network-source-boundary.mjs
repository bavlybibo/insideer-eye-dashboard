import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { cleanNetworkManifestSha256, addedNetworkSource, changedNetworkSource } from "./network-source-profile.mjs";

export function networkSourceManifest(root) {
  const reviewed = "qualification/a2d6-n1/NETWORK_INTEGRATION_SOURCE.sha256";
  const original = "qualification/a2d6-n1/NETWORK_CLEAN_SOURCE.sha256";
  if (!existsSync(path.join(root, original))) return new Map();
  const cleanBytes = readFileSync(path.join(root, original));
  if (createHash("sha256").update(cleanBytes).digest("hex") !== cleanNetworkManifestSha256) throw new Error("Clean Network authority manifest differs");
  const parse = (bytes) => {
    const result = new Map();
    for (const line of bytes.toString("utf8").trim().split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})  ([^\\]+)$/.exec(line);
    if (!match || path.isAbsolute(match[2]) || match[2].split("/").includes("..")) throw new Error("Invalid reviewed independent Network manifest");
      if (result.has(match[2])) throw new Error("Duplicate Network manifest entry");
      result.set(match[2], match[1]);
    }
    return result;
  };
  const baseline = parse(cleanBytes);
  const candidate = existsSync(path.join(root, reviewed)) ? parse(readFileSync(path.join(root, reviewed))) : baseline;
  const allowed = new Set([...baseline.keys(), ...(candidate === baseline ? [] : addedNetworkSource)]);
  if (candidate.size !== allowed.size || [...candidate.keys()].some((file) => !allowed.has(file))) throw new Error("Unapproved independent Network source path");
  for (const [file, hash] of baseline) if (candidate.get(file) !== hash && !changedNetworkSource.includes(file)) throw new Error("Network change exceeds reviewed foundation boundary");
  return new Map([...candidate].map(([file, hash]) => [`modules/network-sensor/${file}`, hash]));
}
export function isReviewedNetworkSource(relativePath, bytes, manifest) {
  const normalized = relativePath.replaceAll("\\", "/");
  if (!normalized.startsWith("modules/network-sensor/")) return false;
  const expected = manifest.get(normalized);
  return Boolean(expected && createHash("sha256").update(bytes).digest("hex") === expected);
}
export function unexpectedAgentSources(root, files) {
  const manifest = networkSourceManifest(root);
  return files.filter((file) => (file.endsWith(".rs") || ["Cargo.toml", "Cargo.lock"].includes(path.basename(file)))
    && !isReviewedNetworkSource(path.relative(root, file), readFileSync(file), manifest));
}
