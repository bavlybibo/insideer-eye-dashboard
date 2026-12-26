import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");
export function validateReleaseIdentity(manifest, lock) {
  if (manifest.name !== "insideer-eye" || manifest.private !== true) throw new Error("RELEASE_PRODUCT_IDENTITY_INVALID");
  if (typeof manifest.version !== "string" || manifest.version.trim() !== manifest.version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)) throw new Error("RELEASE_VERSION_INVALID");
  if (lock.version !== manifest.version || lock.packages?.[""]?.version !== manifest.version || lock.name !== manifest.name) throw new Error("RELEASE_LOCK_IDENTITY_MISMATCH");
  return Object.freeze({ name: manifest.name, version: manifest.version });
}
export const currentRelease = validateReleaseIdentity(JSON.parse(read("package.json")), JSON.parse(read("package-lock.json")));
export const isCurrentProductRelease = (version) => version === currentRelease.version;

// These are derived distribution metadata, never alternative release authorities.
export function synchronizeReleaseMetadata({ write = false } = {}) {
  const mismatches = [];
  const targets = [
    ["Dockerfile", /((?:NEXT_PUBLIC_APP_VERSION=|org\.opencontainers\.image\.version=)")[^"]+(")/g],
    ["docker-compose.yml", /(insideer-eye-(?:console|migrator):)[^\s]+/g],
    ["deployment/ha-reference.compose.yml", /(insideer-eye-(?:console|migrator):)[^\s]+/g],
    ...[".env.example", ".env.production.example", "deployment/runtime.env.example"].map((file) => [file, /(NEXT_PUBLIC_APP_VERSION=")[^"]+(")/g]),
  ];
  for (const [file, pattern] of targets) {
    const source = read(file);
    if (!source.match(pattern)?.length) throw new Error("RELEASE_METADATA_FIELD_MISSING:" + file);
    const fixed = source.replace(pattern, (_match, prefix, suffix) => prefix + currentRelease.version + (typeof suffix === "string" ? suffix : ""));
    if (fixed !== source) { mismatches.push(file); if (write) writeFileSync(new URL(file, root), fixed); }
  }
  return mismatches;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--sync");
  const mismatches = synchronizeReleaseMetadata({ write });
  if (mismatches.length && !write) { console.error("Derived release metadata differs from package.json: " + mismatches.join(", ")); process.exitCode = 1; }
  else console.log(`Release contract ${currentRelease.version}: ${write ? "synchronized" : "PASS"}`);
}
