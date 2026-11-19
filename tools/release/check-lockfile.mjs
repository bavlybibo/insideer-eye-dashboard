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
const nativeBuildPackages = [
  ["@biomejs/biome", "@biomejs/cli-win32-x64", "win32"],
  ["@biomejs/biome", "@biomejs/cli-linux-x64", "linux", "glibc"],
  ["@biomejs/biome", "@biomejs/cli-linux-x64-musl", "linux", "musl"],
  ["next", "@next/swc-win32-x64-msvc", "win32"],
  ["next", "@next/swc-linux-x64-gnu", "linux", "glibc"],
  ["next", "@next/swc-linux-x64-musl", "linux", "musl"],
  ["@tailwindcss/oxide", "@tailwindcss/oxide-win32-x64-msvc", "win32"],
  ["@tailwindcss/oxide", "@tailwindcss/oxide-linux-x64-gnu", "linux", "glibc"],
  ["@tailwindcss/oxide", "@tailwindcss/oxide-linux-x64-musl", "linux", "musl"],
  ["lightningcss", "lightningcss-win32-x64-msvc", "win32"],
  ["lightningcss", "lightningcss-linux-x64-gnu", "linux", "glibc"],
  ["lightningcss", "lightningcss-linux-x64-musl", "linux", "musl"],
];
for (const [parent, name, platform, libc] of nativeBuildPackages) {
  const expected = lock.packages?.[`node_modules/${parent}`]?.optionalDependencies?.[name];
  const entry = lock.packages?.[`node_modules/${name}`];
  // Some older package versions declare their libc only through the package name.
  if (
    !expected ||
    entry?.version !== expected ||
    entry.optional !== true ||
    !entry.cpu?.includes("x64") ||
    !entry.os?.includes(platform) ||
    (libc && entry.libc && !entry.libc.includes(libc)) ||
    !entry.integrity
  ) {
    failures.push(`locked native build package ${name} must match ${parent}'s optional dependency for ${platform}/x64`);
  }
}
if (failures.length) {
  console.error(`Lockfile validation failed (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
const digest = createHash("sha256").update(lockSource).digest("hex");
console.log(`Lockfile valid: npm v3 lock, ${Object.keys(lock.packages).length} package entries, sha256:${digest}`);
