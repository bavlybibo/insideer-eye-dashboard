import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const [packageSource, lockSource] = await Promise.all([
  readFile(new URL("../../package.json", import.meta.url), "utf8"),
  readFile(new URL("../../package-lock.json", import.meta.url), "utf8").catch(() => null),
]);

if (!lockSource) {
  console.error(
    "package-lock.json is required. Run `npm run lockfile:bootstrap` once from a registry-connected trusted environment, review it, and commit it.",
  );
  process.exit(1);
}

const pkg = JSON.parse(packageSource);
const lock = JSON.parse(lockSource);
const failures = [];
if (lock.lockfileVersion !== 3) failures.push(`lockfileVersion must be 3, got ${lock.lockfileVersion}`);
if (lock.name !== pkg.name) failures.push(`lock name ${lock.name} != package name ${pkg.name}`);
if (lock.version !== pkg.version) failures.push(`lock version ${lock.version} != package version ${pkg.version}`);
const root = lock.packages?.[""];
if (!root) failures.push("lockfile root package entry is missing");
else {
  if (root.name !== pkg.name) failures.push("lockfile root name does not match package.json");
  if (root.version !== pkg.version) failures.push("lockfile root version does not match package.json");
  for (const section of ["dependencies", "devDependencies"]) {
    const expected = pkg[section] ?? {};
    const actual = root[section] ?? {};
    for (const [name, version] of Object.entries(expected)) {
      if (actual[name] !== version)
        failures.push(`${section}.${name} is ${actual[name] ?? "missing"} in lockfile, expected ${version}`);
    }
    for (const name of Object.keys(actual)) {
      if (!(name in expected)) failures.push(`${section}.${name} exists in lockfile root but not package.json`);
    }
  }
}
for (const name of Object.keys(pkg.dependencies ?? {})) {
  if (!lock.packages?.[`node_modules/${name}`]) failures.push(`locked package entry missing for dependency ${name}`);
}
for (const name of Object.keys(pkg.devDependencies ?? {})) {
  if (!lock.packages?.[`node_modules/${name}`]) failures.push(`locked package entry missing for devDependency ${name}`);
}
const requiredAlpineBuildPackages = {
  "@next/swc-linux-x64-musl": "16.3.8",
  "@tailwindcss/oxide-linux-x64-musl": "4.3.3",
  "lightningcss-linux-x64-musl": "1.32.0",
};
for (const [name, version] of Object.entries(requiredAlpineBuildPackages)) {
  const entry = lock.packages?.[`node_modules/${name}`];
  if (entry?.version !== version || entry.optional !== true) {
    failures.push(`locked Alpine build package ${name} must be optional at exact version ${version}`);
  }
}
if (failures.length) {
  console.error(`Lockfile validation failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
const digest = createHash("sha256").update(lockSource).digest("hex");
console.log(`Lockfile valid: npm v3 lock, ${Object.keys(lock.packages).length} package entries, sha256:${digest}`);
