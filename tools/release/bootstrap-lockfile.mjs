import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (process.env.CI) {
  console.error("Refusing to generate a lockfile in CI. CI must consume a committed package-lock.json with npm ci.");
  process.exit(1);
}
if (existsSync("package-lock.json") && process.env.R10_REGENERATE_LOCKFILE !== "true") {
  console.error("package-lock.json already exists. Set R10_REGENERATE_LOCKFILE=true only for a deliberate dependency refresh.");
  process.exit(1);
}
const node = process.versions.node;
const npm = spawnSync("npm", ["--version"], { encoding: "utf8" });
if (node !== "22.16.0" || npm.status !== 0 || npm.stdout.trim() !== "10.9.2") {
  console.error(`R10 lockfile generation requires Node 22.16.0 + npm 10.9.2; found Node ${node} + npm ${npm.stdout.trim() || "unknown"}.`);
  process.exit(1);
}
const args = ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund", "--save=false"];
const install = spawnSync("npm", args, { stdio: "inherit" });
if (install.status !== 0) process.exit(install.status ?? 1);
const check = spawnSync("node", ["scripts/check-lockfile.mjs"], { stdio: "inherit" });
process.exit(check.status ?? 1);
